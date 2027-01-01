from __future__ import annotations

import json
import sqlite3
from typing import Any

from app.db.database import log_audit, new_id, utc_now_iso
from app.services.places_service import add_source_to_place, get_place


def serialize_knowledge(conn: sqlite3.Connection, row: sqlite3.Row) -> dict[str, Any]:
    links = conn.execute(
        """
        SELECT p.id, p.name, p.city_name, p.country_name
        FROM knowledge_place_links kpl
        JOIN places p ON p.id = kpl.place_id
        WHERE kpl.knowledge_id = ?
        """,
        (row["id"],),
    ).fetchall()
    versions = conn.execute(
        """
        SELECT id, version_num, title, content, source_label, source_url, source_type, change_reason, changed_by, created_at
        FROM knowledge_versions WHERE knowledge_id = ? ORDER BY version_num DESC
        """,
        (row["id"],),
    ).fetchall()
    return {
        "id": row["id"],
        "topic": row["topic"],
        "title": row["title"],
        "content": row["content"],
        "sourceLabel": row["source_label"],
        "sourceUrl": row["source_url"],
        "sourceType": row["source_type"],
        "status": row["status"],
        "confidence": float(row["confidence"]),
        "activeVersion": int(row["active_version"]),
        "lastCheckedAt": row["last_checked_at"],
        "createdBy": row["created_by"],
        "approvedBy": row["approved_by"],
        "approvedAt": row["approved_at"],
        "createdAt": row["created_at"],
        "updatedAt": row["updated_at"],
        "linkedPlaces": [
            {"id": l["id"], "name": l["name"], "cityName": l["city_name"], "countryName": l["country_name"]}
            for l in links
        ],
        "versions": [
            {
                "id": v["id"],
                "versionNum": v["version_num"],
                "title": v["title"],
                "content": v["content"],
                "sourceLabel": v["source_label"],
                "sourceUrl": v["source_url"],
                "sourceType": v["source_type"],
                "changeReason": v["change_reason"],
                "changedBy": v["changed_by"],
                "createdAt": v["created_at"],
            }
            for v in versions
        ],
    }


def list_knowledge(
    conn: sqlite3.Connection,
    *,
    status_filter: str | None = None,
    place_id: str | None = None,
    query: str | None = None,
) -> list[dict[str, Any]]:
    clauses: list[str] = []
    params: list[Any] = []
    join_sql = ""
    if place_id:
        join_sql = "JOIN knowledge_place_links kpl ON kpl.knowledge_id = k.id"
        clauses.append("kpl.place_id = ?")
        params.append(place_id)
    if status_filter and status_filter != "all":
        clauses.append("k.status = ?")
        params.append(status_filter)
    if query and query.strip():
        like = f"%{query.strip().lower()}%"
        clauses.append("(LOWER(k.title) LIKE ? OR LOWER(k.content) LIKE ? OR LOWER(k.topic) LIKE ?)")
        params.extend([like, like, like])
    where_sql = f"WHERE {' AND '.join(clauses)}" if clauses else ""
    rows = conn.execute(
        f"SELECT k.* FROM knowledge_items k {join_sql} {where_sql} ORDER BY k.updated_at DESC",
        params,
    ).fetchall()
    return [serialize_knowledge(conn, r) for r in rows]


def create_knowledge_item(
    conn: sqlite3.Connection,
    *,
    title: str,
    content: str,
    topic: str = "general",
    source_label: str = "Pengguna",
    source_url: str | None = None,
    source_type: str = "user",
    status: str = "proposed",
    place_ids: list[str] | None = None,
    actor_label: str = "dashboard",
    actor_source: str = "dashboard",
) -> dict[str, Any]:
    clean_title = (title or "").strip()
    clean_content = (content or "").strip()
    if not clean_title or not clean_content:
        raise ValueError("Judul dan isi pengetahuan wajib diisi.")

    if source_type not in ("web", "user", "ai_proposal"):
        source_type = "user"
    if status not in ("proposed", "approved", "rejected", "conflict"):
        status = "proposed"

    # Check for potential conflict with existing approved item on same title/topic
    conflict_row = conn.execute(
        "SELECT id, title, content FROM knowledge_items WHERE LOWER(title) = ? AND status = 'approved' LIMIT 1",
        (clean_title.lower(),),
    ).fetchone()
    if conflict_row and conflict_row["content"].strip().lower() != clean_content.lower():
        status = "conflict"

    kid = new_id("knw")
    now = utc_now_iso()
    approved_by = actor_label if status == "approved" else None
    approved_at = now if status == "approved" else None
    label = "Pengguna (koreksi pengalaman)" if source_type == "user" and not source_label else source_label

    conn.execute(
        """
        INSERT INTO knowledge_items (
            id, topic, title, content, source_label, source_url, source_type, status,
            confidence, active_version, last_checked_at, created_by, approved_by, approved_at, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?, ?, ?, ?, ?)
        """,
        (
            kid,
            (topic or "general").strip()[:80],
            clean_title[:200],
            clean_content[:4000],
            label[:200],
            (source_url or "").strip() or None,
            source_type,
            status,
            0.9 if source_type == "user" else 0.7,
            now,
            actor_label,
            approved_by,
            approved_at,
            now,
            now,
        ),
    )

    conn.execute(
        """
        INSERT INTO knowledge_versions (
            id, knowledge_id, version_num, title, content, source_label, source_url, source_type, change_reason, changed_by
        ) VALUES (?, ?, 1, ?, ?, ?, ?, ?, ?, ?)
        """,
        (new_id("kvr"), kid, clean_title[:200], clean_content[:4000], label[:200], source_url, source_type, "Initial entry", actor_label),
    )

    for pid in place_ids or []:
        if conn.execute("SELECT 1 FROM places WHERE id = ?", (pid,)).fetchone():
            conn.execute(
                "INSERT OR IGNORE INTO knowledge_place_links (knowledge_id, place_id) VALUES (?, ?)",
                (kid, pid),
            )

    if status in ("proposed", "conflict"):
        item_type = "knowledge_conflict" if status == "conflict" else "knowledge_proposal"
        summary = (
            f"Konflik fakta dengan pengetahuan aktif '{conflict_row['title']}'. Tinjau sebelum menyetujui."
            if conflict_row
            else f"Usulan pengetahuan baru ({label}). Satu persetujuan di dashboard cukup untuk mengaktifkan."
        )
        conn.execute(
            """
            INSERT INTO review_items (id, item_type, status, knowledge_id, title, summary, payload_json)
            VALUES (?, ?, 'pending', ?, ?, ?, ?)
            """,
            (
                new_id("rev"),
                item_type,
                kid,
                clean_title[:200],
                summary,
                json.dumps({"conflictWithId": conflict_row["id"] if conflict_row else None}, ensure_ascii=False),
            ),
        )

    log_audit(
        conn,
        actor_label=actor_label,
        actor_source=actor_source,
        action="knowledge.created",
        entity_type="knowledge_item",
        entity_id=kid,
        details={"status": status, "sourceType": source_type},
    )
    row = conn.execute("SELECT * FROM knowledge_items WHERE id = ?", (kid,)).fetchone()
    return serialize_knowledge(conn, row)


def update_knowledge_item(
    conn: sqlite3.Connection,
    knowledge_id: str,
    *,
    title: str | None = None,
    content: str | None = None,
    source_label: str | None = None,
    source_url: str | None = None,
    source_type: str | None = None,
    change_reason: str = "Koreksi pengguna",
    actor_label: str = "dashboard",
    actor_source: str = "dashboard",
) -> dict[str, Any]:
    row = conn.execute("SELECT * FROM knowledge_items WHERE id = ?", (knowledge_id,)).fetchone()
    if not row:
        raise LookupError("Item pengetahuan tidak ditemukan.")

    new_version = int(row["active_version"]) + 1
    new_title = (title or row["title"]).strip()
    new_content = (content or row["content"]).strip()
    new_source_label = (source_label or row["source_label"]).strip()
    new_source_url = source_url if source_url is not None else row["source_url"]
    new_source_type = source_type if source_type in ("web", "user", "ai_proposal") else row["source_type"]
    now = utc_now_iso()

    conn.execute(
        """
        UPDATE knowledge_items
        SET title = ?, content = ?, source_label = ?, source_url = ?, source_type = ?,
            active_version = ?, last_checked_at = ?, updated_at = ?
        WHERE id = ?
        """,
        (new_title, new_content, new_source_label, new_source_url, new_source_type, new_version, now, now, knowledge_id),
    )
    conn.execute(
        """
        INSERT INTO knowledge_versions (
            id, knowledge_id, version_num, title, content, source_label, source_url, source_type, change_reason, changed_by
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        """,
        (
            new_id("kvr"),
            knowledge_id,
            new_version,
            new_title,
            new_content,
            new_source_label,
            new_source_url,
            new_source_type,
            change_reason,
            actor_label,
        ),
    )
    log_audit(
        conn,
        actor_label=actor_label,
        actor_source=actor_source,
        action="knowledge.updated",
        entity_type="knowledge_item",
        entity_id=knowledge_id,
        details={"version": new_version, "reason": change_reason},
    )
    updated = conn.execute("SELECT * FROM knowledge_items WHERE id = ?", (knowledge_id,)).fetchone()
    return serialize_knowledge(conn, updated)


def decide_knowledge_item(
    conn: sqlite3.Connection,
    knowledge_id: str,
    decision: str,
    *,
    actor_label: str = "dashboard",
    actor_source: str = "dashboard",
) -> dict[str, Any]:
    if decision not in ("approved", "rejected"):
        raise ValueError("Decision harus 'approved' atau 'rejected'.")
    row = conn.execute("SELECT * FROM knowledge_items WHERE id = ?", (knowledge_id,)).fetchone()
    if not row:
        raise LookupError("Item pengetahuan tidak ditemukan.")

    now = utc_now_iso()
    conn.execute(
        """
        UPDATE knowledge_items
        SET status = ?, approved_by = ?, approved_at = ?, updated_at = ?
        WHERE id = ?
        """,
        (decision, actor_label, now, now, knowledge_id),
    )
    conn.execute(
        """
        UPDATE review_items
        SET status = ?, resolved_by = ?, resolved_at = ?
        WHERE knowledge_id = ? AND status = 'pending'
        """,
        (decision, actor_label, now, knowledge_id),
    )
    log_audit(
        conn,
        actor_label=actor_label,
        actor_source=actor_source,
        action=f"knowledge.{decision}",
        entity_type="knowledge_item",
        entity_id=knowledge_id,
    )
    updated = conn.execute("SELECT * FROM knowledge_items WHERE id = ?", (knowledge_id,)).fetchone()
    return serialize_knowledge(conn, updated)


def list_review_items(conn: sqlite3.Connection, status_filter: str = "pending") -> list[dict[str, Any]]:
    if status_filter == "all":
        rows = conn.execute("SELECT * FROM review_items ORDER BY created_at DESC").fetchall()
    else:
        rows = conn.execute(
            "SELECT * FROM review_items WHERE status = ? ORDER BY created_at DESC",
            (status_filter,),
        ).fetchall()
    out: list[dict[str, Any]] = []
    for r in rows:
        try:
            payload = json.loads(r["payload_json"] or "{}")
        except Exception:
            payload = {}
        comparison = None
        if r["item_type"] == "duplicate_place":
            branches = conn.execute(
                "SELECT id, name, address, city_name, country_name, maps_url FROM places WHERE id IN (?, ?)",
                (r["target_place_id"], r["candidate_place_id"]),
            ).fetchall()
            by_id = {branch["id"]: dict(branch) for branch in branches}
            comparison = {
                "existing": by_id.get(r["target_place_id"]),
                "candidate": by_id.get(r["candidate_place_id"]),
            }
        out.append(
            {
                "id": r["id"],
                "itemType": r["item_type"],
                "status": r["status"],
                "targetPlaceId": r["target_place_id"],
                "candidatePlaceId": r["candidate_place_id"],
                "knowledgeId": r["knowledge_id"],
                "title": r["title"],
                "summary": r["summary"],
                "payload": payload,
                "branchComparison": comparison,
                "resolutionNote": r["resolution_note"],
                "resolvedBy": r["resolved_by"],
                "resolvedAt": r["resolved_at"],
                "createdAt": r["created_at"],
            }
        )
    return out


def resolve_review_item(
    conn: sqlite3.Connection,
    review_id: str,
    action: str,
    *,
    note: str = "",
    actor_label: str = "dashboard",
    actor_source: str = "dashboard",
) -> dict[str, Any]:
    row = conn.execute("SELECT * FROM review_items WHERE id = ?", (review_id,)).fetchone()
    if not row:
        raise LookupError("Review item tidak ditemukan.")

    now = utc_now_iso()
    new_status = "resolved"

    if row["knowledge_id"] and action in ("approve", "reject"):
        decide_knowledge_item(
            conn,
            row["knowledge_id"],
            "approved" if action == "approve" else "rejected",
            actor_label=actor_label,
            actor_source=actor_source,
        )
        new_status = "approved" if action == "approve" else "rejected"
    elif row["item_type"] == "duplicate_place" and action == "merge":
        target_id = row["target_place_id"]
        cand_id = row["candidate_place_id"]
        if target_id and cand_id and target_id != cand_id:
            cand = get_place(conn, cand_id)
            if cand:
                for src in cand.get("sources") or []:
                    add_source_to_place(
                        conn,
                        target_id,
                        platform=src.get("platform"),
                        label=src.get("label") or "Merged source",
                        url=src.get("url"),
                        note=src.get("note"),
                        strength=src.get("strength", "clue"),
                    )
                conn.execute(
                    "UPDATE itinerary_items SET place_id = ? WHERE place_id = ?",
                    (target_id, cand_id),
                )
                conn.execute(
                    "INSERT OR IGNORE INTO knowledge_place_links (knowledge_id, place_id) "
                    "SELECT knowledge_id, ? FROM knowledge_place_links WHERE place_id = ?",
                    (target_id, cand_id),
                )
                conn.execute("DELETE FROM places WHERE id = ?", (cand_id,))
        new_status = "merged"
    elif action == "reject":
        new_status = "rejected"
    elif action == "approve":
        new_status = "approved"

    conn.execute(
        """
        UPDATE review_items
        SET status = ?, resolution_note = ?, resolved_by = ?, resolved_at = ?
        WHERE id = ?
        """,
        (new_status, note, actor_label, now, review_id),
    )
    log_audit(
        conn,
        actor_label=actor_label,
        actor_source=actor_source,
        action=f"review.{action}",
        entity_type="review_item",
        entity_id=review_id,
        details={"newStatus": new_status, "note": note},
    )
    return {"id": review_id, "status": new_status}
