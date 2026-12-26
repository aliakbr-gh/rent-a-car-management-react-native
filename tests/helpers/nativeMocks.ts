jest.mock('../../src/native/NativeRentDocs', () => ({
  __esModule: true,
  default: {
    createPdf: jest.fn(async () => '/cache/slip.pdf'), print: jest.fn(async () => undefined), shareFile: jest.fn(async () => true),
    writeShared: jest.fn(async () => '/cache/backup.json'),
  },
}));
jest.mock('../../src/backup/google', () => ({
  connectDrive: jest.fn(), connectedAccount: jest.fn(async () => null), disconnectDrive: jest.fn(), drive: {},
}));
jest.mock('../../src/backup/service', () => ({ hasSafetyCopy: jest.fn(async () => false) }));
