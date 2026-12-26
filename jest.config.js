module.exports = {
  // Rules and SQL run in plain Node; only the UI tests pay for the React Native environment.
  projects: [
    {
      displayName: 'logic',
      testEnvironment: 'node',
      testMatch: ['<rootDir>/tests/**/*.test.ts'],
    },
    {
      displayName: 'ui',
      preset: '@react-native/jest-preset',
      testMatch: ['<rootDir>/tests/**/*.test.tsx'],
      setupFiles: ['<rootDir>/tests/helpers/nativeMocks.ts'],
      // The icons ship as .mjs, which the preset does not transform.
      transform: { '^.+\\.mjs$': 'babel-jest' },
      transformIgnorePatterns: [
        'node_modules/(?!((jest-)?react-native|@react-native(-community)?|@react-navigation|lucide-react-native|@op-engineering|@dr.pogodin)/)',
      ],
    },
  ],
};
