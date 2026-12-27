# Rent A Car Management

An offline-first app to run a rent-a-car business: React Native 0.89, TypeScript and SQLite,
in English and Urdu (right-to-left, Nastaliq). No account or server is needed.

## What it does

- **Cars:** my own cars and cars held on shares, with a percentage for each partner; insurance,
  token tax and service reminders.
- **Customers:** mobile and WhatsApp numbers, CNIC, licence, guarantor. A returning customer is found
  by any number in any format (`0300-1234567`, `+92 300 1234567`), by name or by CNIC.
- **Bookings:** reserve, hand over, return. No double booking. Late days and extra km are worked out;
  fuel, damage and challan can be added.
- **Money:** payments, security deposits, expenses, customer and partner ledgers, cash book.
- **Analysis:** profit and loss, profit and use of each car, investment recovered, dues, best customers.
- **Slips:** 58 or 80 mm POS slip and payment receipt: print, PDF, WhatsApp (PDF or text), SMS.
- **Messages:** confirmation, return reminder, overdue, payment reminder, thank you.
- **Reports:** nine PDF reports and statements by month, year or all time.
- **Backup:** to a file or the user's own Google Drive, checked before a restore.

## Business rules

- Income and partner shares count on the day a car is returned. The customer owes from hand-over.
- **Net** sharing: partners get their percentage of the rent and bear the same percentage of the car's
  expenses. **Gross** sharing: they are paid on rent alone.
- Driver, delivery, fuel and toll charges are not shared. Damage charges are shared only on net.
- Changing a car's shares never changes past entries.
- A security deposit is the customer's money, never income, until part of it is used for the bill.
- A new day is charged once the grace time (2 hours unless changed) has passed.

## Run it

Needs Node 22+, JDK 17 and the Android SDK.

```sh
npm install
npm start            # in one terminal
npm run android      # in another
```

Tests and checks:

```sh
npm run test:logic   # rules and SQL, against a real SQLite engine
npm run test:ui      # whole-app flows
npm run typecheck
npm run lint
```

Release build: `cd android && ./gradlew assembleRelease`. It is signed with the debug key; before
publishing, [make your own key](https://reactnative.dev/docs/signed-apk-android).

The iOS folder is the untouched template: PDF, printing and file sharing are written for Android only.

## Set up Google Drive backup

File backup works at once. Google Drive needs a one-time setup in your own Google Cloud account:

1. In [Google Cloud Console](https://console.cloud.google.com), create a project and enable the
   **Google Drive API**.
2. Set up the **OAuth consent screen** and add the scope `.../auth/drive.file`. While the app is in
   testing, add your Google account as a test user.
3. Create an **OAuth client ID** of type **Android** with package name `com.aliakbr.rentacar` and the
   SHA-1 of the key that signs the app. For the debug key:

   ```sh
   keytool -list -v -keystore android/app/debug.keystore -storepass android
   ```

   Add another client for your own release key, and for the Play Store's signing key if you publish.

No file or key has to be added to the code. The app can only see the backups it made itself.

## The Urdu font

The repository has Noto Nastaliq Urdu ([SIL Open Font License](https://openfontlicense.org)). To build with
another Nastaliq font, such as Jameel Noori Nastaleeq, save it as
`android/app/local-assets/fonts/UrduNastaliq.ttf`. That folder is used first and is kept out of git, because
such fonts may not be free to redistribute. Bold text is drawn from the same file. The text size suits
Jameel Noori Nastaleeq; for another font, change `URDU_SCALE` in `src/ui/theme.ts`.

## Code

`src/db` (driver, migrations) → `src/features` (rules and queries) → `src/docs` (slips, reports,
messages) and `src/backup` → `src/screens`. To change the database, add a migration to
`src/db/migrations.ts`; never edit one that has been released.
