import js from '@eslint/js';
import tseslint from 'typescript-eslint';
import sonarjs from 'eslint-plugin-sonarjs';

/** The table and command types that only smart constructors and parseCommand may produce. */
const TABLE_TYPES = '/^(Piece|Stack|TableObject|Command)$/';
const TABLE_INVARIANTS = [
  {
    selector: [
      `TSAsExpression > TSTypeReference[typeName.name=${TABLE_TYPES}]`,
      `TSAsExpression > TSUnionType > TSTypeReference[typeName.name=${TABLE_TYPES}]`,
    ].join(', '),
    message:
      'Do not cast to a table or command type: use pieceAt, itemsOf or piecesOf for pieces, and parseCommand for commands from JSON.',
  },
  {
    selector: 'Literal[value=/^(hand|surface):/], TemplateElement[value.raw=/^(hand|surface):/]',
    message:
      'Spell targets through table/refs.ts: toHand, toSurface, handTarget and surfaceTarget.',
  },
];

// Also read by scripts/ci/quality-summary.ts, so the CI summary reports against the same limit.
export const COGNITIVE_COMPLEXITY_LIMIT = 15;

export default tseslint.config(
  {
    ignores: [
      '**/node_modules/**',
      '**/dist/**',
      'packages/formats/schema/**',
      'coverage/**',
      '.reports/**',
    ],
  },
  js.configs.recommended,
  ...tseslint.configs.strictTypeChecked,
  ...tseslint.configs.stylisticTypeChecked,
  sonarjs.configs.recommended,
  {
    languageOptions: {
      parserOptions: { projectService: true, tsconfigRootDir: import.meta.dirname },
    },
    rules: {
      '@typescript-eslint/no-unused-vars': ['error', { argsIgnorePattern: '^_' }],
      // noUncheckedIndexedAccess makes `!` the honest way to say "this index exists".
      '@typescript-eslint/no-non-null-assertion': 'off',
      '@typescript-eslint/restrict-template-expressions': [
        'error',
        { allowNumber: true, allowBoolean: true },
      ],
      '@typescript-eslint/no-confusing-void-expression': 'off',
      // A switch over a union names every member, so adding one is a decision at each switch.
      '@typescript-eslint/switch-exhaustiveness-check': [
        'error',
        { considerDefaultExhaustiveForUnions: false, requireDefaultForNonUnion: false },
      ],
      'sonarjs/no-nested-template-literals': 'off',
      // Security hotspots meant for human review, not build failures. Seeded RNG and
      // loopback addresses are deliberate here.
      'sonarjs/pseudo-random': 'off',
      'sonarjs/no-hardcoded-ip': 'off',
      'sonarjs/no-os-command-from-path': 'off',

      // Size and complexity limits.
      'sonarjs/cognitive-complexity': ['error', COGNITIVE_COMPLEXITY_LIMIT],
      'max-depth': ['error', 4],
      'max-params': ['error', 4],
      'max-lines-per-function': ['error', { max: 80, skipBlankLines: true, skipComments: true }],
      'max-lines': ['error', { max: 400, skipBlankLines: true, skipComments: true }],
    },
  },
  {
    // The core is pure and deterministic (decision 6): randomness comes from the seeded
    // generator stored in the table, and times are passed in by the server.
    files: ['packages/core/src/**'],
    rules: {
      'no-restricted-properties': [
        'error',
        {
          object: 'Math',
          property: 'random',
          message: 'The core is deterministic: draw from the seeded generator in table/rng.ts.',
        },
      ],
      'no-restricted-globals': [
        'error',
        { name: 'Date', message: 'The core reads no clock: have the server pass the time in.' },
        {
          name: 'performance',
          message: 'The core reads no clock: have the server pass the time in.',
        },
      ],
    },
  },
  {
    // Invariants the types encode (REVIEW.md, "Invariants in types"): a cast or a
    // hand-spelled target would step around them without the compiler seeing it.
    files: ['packages/server/src/**', 'packages/app/src/**'],
    rules: { 'no-restricted-syntax': ['error', ...TABLE_INVARIANTS] },
  },
  {
    // In core, also: undo compares table objects by identity, so a change is a new
    // object, never a copy with a field deleted.
    files: ['packages/core/src/**'],
    ignores: ['packages/core/src/table/refs.ts'],
    rules: {
      'no-restricted-syntax': [
        'error',
        ...TABLE_INVARIANTS,
        {
          selector: "UnaryExpression[operator='delete']",
          message: 'Build a new object with withChanges instead of deleting from a copy.',
        },
      ],
    },
  },
  {
    files: ['packages/*/test/**', 'scripts/test/**', 'examples/*/test/**', 'e2e/**'],
    rules: {
      'max-lines': 'off',
      'max-lines-per-function': 'off',
      'sonarjs/no-alphabetical-sort': 'off',
      '@typescript-eslint/no-unsafe-assignment': 'off',
      '@typescript-eslint/no-unsafe-member-access': 'off',
      '@typescript-eslint/no-unsafe-argument': 'off',
      '@typescript-eslint/no-unsafe-call': 'off',
      '@typescript-eslint/unbound-method': 'off',
    },
  },
  { files: ['**/*.js', '**/*.mjs', '**/*.cjs'], ...tseslint.configs.disableTypeChecked },
  {
    files: ['**/*.cjs'],
    languageOptions: { sourceType: 'commonjs', globals: { module: 'writable' } },
  },
);
