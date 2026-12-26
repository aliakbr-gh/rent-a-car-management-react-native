import { Linking } from 'react-native';
import RentDocs from '../native/NativeRentDocs';
import { AppError } from '../utils/errors';

export interface Printable {
  html: string;
  fileName: string;
  widthMm: number;
  /** 0: one page as long as its content, for a paper roll. */
  heightMm: number;
}

const A4 = { widthMm: 210, heightMm: 297 };
export const a4 = (html: string, fileName: string): Printable => ({ html, fileName, ...A4 });

function native() {
  if (!RentDocs) {
    throw new AppError('documentsUnavailable');
  }
  return RentDocs;
}

/** Shares as PDF. A WhatsApp number opens that chat; false means WhatsApp is not installed. */
export async function sharePdf(doc: Printable, whatsappNumber = ''): Promise<boolean> {
  const docs = native();
  const path = await docs.createPdf(doc.html, doc.fileName, doc.widthMm, doc.heightMm);
  return docs.shareFile(path, 'application/pdf', whatsappNumber);
}

export const printDocument = (doc: Printable) =>
  native().print(doc.html, doc.fileName, doc.widthMm, doc.heightMm);

/** Opens a chat, SMS or call. False when no app can. */
export const openUrl = (url: string): Promise<boolean> =>
  Linking.openURL(url).then(() => true, () => false);
