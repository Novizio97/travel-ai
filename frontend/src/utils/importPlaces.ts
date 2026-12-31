import type { PlaceCategory, PlaceItem, PlaceStatus } from '../types/place';
import { normalizeText } from './places';

export interface ParsedImportRow {
  rowNumber: number;
  nama: string;
  kategori: PlaceCategory;
  negaraWilayah: string;
  lokasi: string;
  daerah: string;
  city: string;
  penjelasan: string;
  linkVideo: string;
  status: PlaceStatus;
  error?: string;
  isDuplicate: boolean;
}

export interface ImportParseResult {
  delimiter: '\t' | ',' | ';';
  rows: ParsedImportRow[];
  validCount: number;
  duplicateCount: number;
  invalidCount: number;
}

export const SAMPLE_IMPORT_CSV = [
  'Nama,Kategori,Negara/Wilayah,Lokasi,Daerah,City,Penjelasan,Link Video',
  'Contoh Ramen Malam,Tempat Makan,Jepang,https://maps.google.com/?q=Contoh+Ramen+Malam+Osaka,Namba,Osaka (Contoh),Contoh data impor dari salinan spreadsheet.,https://contoh-sumber.lokal/video/ramen-malam',
  'Contoh Taman Lampion,Tempat Menarik,Taiwan (Contoh),https://maps.google.com/?q=Contoh+Taman+Lampion+Taichung,Distrik Barat (Contoh),Taichung (Contoh),Contoh tempat menarik hasil impor CSV.,',
  'Menya Ishii,,Jepang,,Hakata,Fukuoka,,',
].join('\n');

export function detectDelimiter(text: string): '\t' | ',' | ';' {
  const firstLine =
    text
      .split(/\r?\n/)
      .map((line) => line.trim())
      .find((line) => line.length > 0) ?? '';

  const tabCount = (firstLine.match(/\t/g) ?? []).length;
  const semiCount = (firstLine.match(/;/g) ?? []).length;
  const commaCount = (firstLine.match(/,/g) ?? []).length;

  if (tabCount >= commaCount && tabCount >= semiCount && tabCount > 0) {
    return '\t';
  }
  if (semiCount > commaCount && semiCount > 0) {
    return ';';
  }
  return ',';
}

export function parseDelimitedRecords(text: string, delimiter: string): string[][] {
  const records: string[][] = [];
  let currentRow: string[] = [];
  let currentField = '';
  let inQuotes = false;

  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i];

    if (inQuotes) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          currentField += '"';
          i += 1;
        } else {
          inQuotes = false;
        }
      } else {
        currentField += ch;
      }
      continue;
    }

    if (ch === '"') {
      inQuotes = true;
    } else if (ch === delimiter) {
      currentRow.push(currentField.trim());
      currentField = '';
    } else if (ch === '\r') {
      if (text[i + 1] === '\n') {
        i += 1;
      }
      currentRow.push(currentField.trim());
      if (currentRow.some((cell) => cell.length > 0)) {
        records.push(currentRow);
      }
      currentRow = [];
      currentField = '';
    } else if (ch === '\n') {
      currentRow.push(currentField.trim());
      if (currentRow.some((cell) => cell.length > 0)) {
        records.push(currentRow);
      }
      currentRow = [];
      currentField = '';
    } else {
      currentField += ch;
    }
  }

  currentRow.push(currentField.trim());
  if (currentRow.some((cell) => cell.length > 0)) {
    records.push(currentRow);
  }

  return records;
}

type CanonicalColumn =
  | 'nama'
  | 'kategori'
  | 'negaraWilayah'
  | 'lokasi'
  | 'daerah'
  | 'city'
  | 'penjelasan'
  | 'linkVideo'
  | 'status';

function mapHeaderToColumn(header: string): CanonicalColumn | null {
  const cleaned = header
    .trim()
    .toLocaleLowerCase('id-ID')
    .replace(/[._-]+/g, ' ')
    .replace(/\s+/g, ' ');

  if (['nama', 'name', 'nama tempat', 'tempat', 'place'].includes(cleaned)) {
    return 'nama';
  }
  if (['kategori', 'category', 'jenis', 'tipe'].includes(cleaned)) {
    return 'kategori';
  }
  if (
    ['negara/wilayah', 'negara / wilayah', 'negara', 'wilayah', 'country', 'region'].includes(
      cleaned,
    )
  ) {
    return 'negaraWilayah';
  }
  if (
    [
      'lokasi',
      'lokasi maps',
      'link maps',
      'google maps',
      'link google maps',
      'maps',
      'gmaps',
      'location',
    ].includes(cleaned)
  ) {
    return 'lokasi';
  }
  if (['daerah', 'area', 'distrik', 'district', 'kawasan'].includes(cleaned)) {
    return 'daerah';
  }
  if (['city', 'kota'].includes(cleaned)) {
    return 'city';
  }
  if (
    ['penjelasan', 'deskripsi', 'catatan', 'keterangan', 'description', 'notes'].includes(cleaned)
  ) {
    return 'penjelasan';
  }
  if (
    ['link video', 'video', 'sumber', 'link sumber', 'source', 'url'].includes(cleaned)
  ) {
    return 'linkVideo';
  }
  if (['status', 'verifikasi'].includes(cleaned)) {
    return 'status';
  }
  return null;
}

function normalizeImportedCategory(raw: string): PlaceCategory {
  const value = normalizeText(raw);
  if (!value) return '';
  if (
    value.includes('makan') ||
    value.includes('kuliner') ||
    value.includes('kopi') ||
    value.includes('restoran') ||
    value.includes('food')
  ) {
    return 'Tempat Makan';
  }
  if (
    value.includes('menarik') ||
    value.includes('wisata') ||
    value.includes('destinasi') ||
    value.includes('taman') ||
    value.includes('attraction')
  ) {
    return 'Tempat Menarik';
  }
  return '';
}

function normalizeImportedStatus(raw: string): PlaceStatus {
  const value = normalizeText(raw);
  if (value.includes('verif') || value === 'ok' || value === 'selesai') {
    return 'Terverifikasi';
  }
  return 'Perlu ditinjau';
}

function buildPlaceKey(nama: string, negaraWilayah: string): string {
  return `${normalizeText(nama)}::${normalizeText(negaraWilayah)}`;
}

export function parseImportedPlaces(
  rawText: string,
  existingPlaces: PlaceItem[],
): ImportParseResult {
  const trimmed = rawText.trim();
  if (!trimmed) {
    return {
      delimiter: ',',
      rows: [],
      validCount: 0,
      duplicateCount: 0,
      invalidCount: 0,
    };
  }

  const delimiter = detectDelimiter(trimmed);
  const records = parseDelimitedRecords(trimmed, delimiter);
  if (records.length === 0) {
    return {
      delimiter,
      rows: [],
      validCount: 0,
      duplicateCount: 0,
      invalidCount: 0,
    };
  }

  const firstRowMapped = records[0].map(mapHeaderToColumn);
  const hasHeaderRow = firstRowMapped.some((col) => col !== null);

  // Fallback default column order matching the unified dashboard table when no header row is provided
  const fallbackColumns: CanonicalColumn[] = [
    'nama',
    'negaraWilayah',
    'lokasi',
    'daerah',
    'city',
    'penjelasan',
    'linkVideo',
  ];

  const columnMap = hasHeaderRow ? firstRowMapped : fallbackColumns;
  const dataRecords = hasHeaderRow ? records.slice(1) : records;

  const existingKeys = new Set(
    existingPlaces.map((p) => buildPlaceKey(p.nama, p.negaraWilayah)),
  );
  const seenInBatch = new Set<string>();

  const rows: ParsedImportRow[] = [];
  let validCount = 0;
  let duplicateCount = 0;
  let invalidCount = 0;

  dataRecords.forEach((record, index) => {
    const rowNumber = hasHeaderRow ? index + 2 : index + 1;
    const fields: Record<CanonicalColumn, string> = {
      nama: '',
      kategori: '',
      negaraWilayah: '',
      lokasi: '',
      daerah: '',
      city: '',
      penjelasan: '',
      linkVideo: '',
      status: '',
    };

    record.forEach((cellValue, colIdx) => {
      const target = columnMap[colIdx];
      if (target) {
        fields[target] = cellValue.trim();
      }
    });

    let error: string | undefined;
    if (!fields.nama && !fields.negaraWilayah) {
      error = 'Nama dan Negara/Wilayah kosong.';
    } else if (!fields.nama) {
      error = 'Kolom Nama wajib diisi.';
    } else if (!fields.negaraWilayah) {
      error = 'Kolom Negara/Wilayah wajib diisi.';
    }

    const key = buildPlaceKey(fields.nama, fields.negaraWilayah);
    const isDuplicate =
      !error && (existingKeys.has(key) || seenInBatch.has(key));

    if (!error) {
      seenInBatch.add(key);
    }

    if (error) {
      invalidCount += 1;
    } else if (isDuplicate) {
      duplicateCount += 1;
    } else {
      validCount += 1;
    }

    rows.push({
      rowNumber,
      nama: fields.nama,
      kategori: normalizeImportedCategory(fields.kategori),
      negaraWilayah: fields.negaraWilayah,
      lokasi: fields.lokasi,
      daerah: fields.daerah,
      city: fields.city,
      penjelasan: fields.penjelasan,
      linkVideo: fields.linkVideo,
      status: normalizeImportedStatus(fields.status),
      error,
      isDuplicate,
    });
  });

  return {
    delimiter,
    rows,
    validCount,
    duplicateCount,
    invalidCount,
  };
}

export function buildPlaceItemsFromImport(
  rows: ParsedImportRow[],
  skipDuplicates: boolean,
  idPrefix = `imp-${Date.now()}`,
): PlaceItem[] {
  return rows
    .filter((row) => !row.error && (!skipDuplicates || !row.isDuplicate))
    .map((row, index) => ({
      id: `${idPrefix}-${index + 1}`,
      nama: row.nama,
      kategori: row.kategori,
      negaraWilayah: row.negaraWilayah,
      lokasi: row.lokasi,
      daerah: row.daerah,
      city: row.city,
      penjelasan: row.penjelasan,
      linkVideo: row.linkVideo,
      status: row.status,
      favorit: false,
      sudahDikunjungi: false,
      asalData: 'Impor CSV / Google Sheets (Simulasi)',
      baruDitambahkan: true,
      diperbaruiPada: 'Baru diimpor (simulasi lokal)',
    }));
}
