import { TurboModuleRegistry, type TurboModule } from 'react-native';

export interface Spec extends TurboModule {
  /** Writes a PDF and resolves with its path. A height of 0 makes one page as tall as the content. */
  createPdf(
    html: string,
    fileName: string,
    widthMm: number,
    heightMm: number,
  ): Promise<string>;
  /** Opens the system print dialog. */
  print(html: string, jobName: string, widthMm: number, heightMm: number): Promise<void>;
  /** Writes text to the folder that `shareFile` may share from, and resolves with its path. */
  writeShared(fileName: string, text: string): Promise<string>;
  /**
   * Shares a file made here. With a WhatsApp number it opens that chat directly, and resolves
   * false when WhatsApp is not installed. An empty number opens the share sheet.
   */
  shareFile(path: string, mimeType: string, whatsappNumber: string): Promise<boolean>;
}

export default TurboModuleRegistry.get<Spec>('RentDocs');
