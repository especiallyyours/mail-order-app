import { Readable } from "node:stream";
import { google, drive_v3 } from "googleapis";

// Backs up every uploaded scan to a Google Drive folder as a safety net,
// independent of the app's own storage. Follows the same house pattern as
// extraction.ts/googleSheets.ts: no-op silently if not configured, wrap in
// try/catch, console.error on failure, never throw — a Drive outage must
// never block order creation. Uses the same service account as
// googleSheets.ts, scoped narrowly to drive.file (only files this app
// creates, not read access to the rest of the account's Drive).

const FOLDER_ID = process.env.GOOGLE_DRIVE_BACKUP_FOLDER_ID;

let cachedClient: drive_v3.Drive | null = null;

function getClient(): drive_v3.Drive | null {
  if (cachedClient) return cachedClient;
  if (!process.env.GOOGLE_SERVICE_ACCOUNT_JSON || !FOLDER_ID) return null;
  try {
    const credentials = JSON.parse(process.env.GOOGLE_SERVICE_ACCOUNT_JSON);
    const auth = new google.auth.GoogleAuth({
      credentials,
      scopes: ["https://www.googleapis.com/auth/drive.file"],
    });
    cachedClient = google.drive({ version: "v3", auth });
    return cachedClient;
  } catch (err) {
    console.error("googleDrive: failed to construct client:", err);
    return null;
  }
}

export async function backupScanToDrive(input: {
  orderId: string;
  bytes: Buffer;
  mimeType: string;
  originalFilename: string;
}): Promise<void> {
  const drive = getClient();
  if (!drive) return;
  try {
    await drive.files.create({
      requestBody: {
        name: `${input.orderId}_${input.originalFilename}`,
        parents: [FOLDER_ID!],
      },
      media: {
        mimeType: input.mimeType,
        body: Readable.from(input.bytes),
      },
      fields: "id",
    });
  } catch (err) {
    console.error(`googleDrive: backupScanToDrive(${input.orderId}) failed:`, err);
  }
}
