import QRCode from 'qrcode';

export function buildTableQrPayload(table) {
  return JSON.stringify({
    type: 'restaurant-table',
    table_id: table.id,
    table_number: table.table_number,
    section_id: table.section_id
  });
}

export async function generateTableQrDataUrl(table) {
  const payload = buildTableQrPayload(table);

  return QRCode.toDataURL(payload, {
    errorCorrectionLevel: 'M',
    margin: 1,
    scale: 5,
    color: {
      dark: '#0f172a',
      light: '#ffffff'
    }
  });
}
