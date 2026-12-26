import { GoogleSignin, isErrorWithCode, statusCodes } from '@react-native-google-signin/google-signin';
import { AppError } from '../utils/errors';
import { DriveClient } from './drive';

const SCOPE = 'https://www.googleapis.com/auth/drive.file';

GoogleSignin.configure({ scopes: [SCOPE] });

/** Sign-in fails with this code when the app has no matching OAuth client in Google Cloud. */
const DEVELOPER_ERROR = '10';

function explain(error: unknown): unknown {
  if (isErrorWithCode(error)) {
    if (error.code === DEVELOPER_ERROR || /DEVELOPER_ERROR/.test(error.message)) {
      return new AppError('driveNotSetUp');
    }
    if (error.code === statusCodes.PLAY_SERVICES_NOT_AVAILABLE) {
      return new AppError('noPlayServices');
    }
    if (/NETWORK_ERROR/.test(error.message) || error.code === '7') {
      return new AppError('noInternet');
    }
  }
  return error;
}

/** Resolves with the account's email, or null when the person closes the dialog. */
export async function connectDrive(): Promise<string | null> {
  try {
    await GoogleSignin.hasPlayServices();
    const result = await GoogleSignin.signIn();
    if (result.type !== 'success') {
      return null;
    }
    if (!result.data.scopes.includes(SCOPE)) {
      const added = await GoogleSignin.addScopes({ scopes: [SCOPE] });
      if (added?.type !== 'success') {
        throw new AppError('driveNoAccess');
      }
    }
    return result.data.user.email;
  } catch (error) {
    throw explain(error);
  }
}

/** The account still connected from an earlier run, without showing anything. */
export async function connectedAccount(): Promise<string | null> {
  if (!GoogleSignin.hasPreviousSignIn()) {
    return null;
  }
  try {
    const result = await GoogleSignin.signInSilently();
    return result.type === 'success' ? result.data.user.email : null;
  } catch {
    // Offline is not signed out; the last known account is still right.
    return GoogleSignin.getCurrentUser()?.user.email ?? null;
  }
}

export const disconnectDrive = () => GoogleSignin.signOut();

export const drive = new DriveClient({
  getToken: async () => {
    try {
      return (await GoogleSignin.getTokens()).accessToken;
    } catch (error) {
      const known = explain(error);
      throw known instanceof AppError ? known : new AppError('driveSignInAgain');
    }
  },
  invalidate: async token => {
    await GoogleSignin.clearCachedAccessToken(token);
  },
});
