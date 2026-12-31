# Liquid Glass button component

This is an isolated React + TypeScript + Tailwind CSS v4 component layer. The existing Sitework HTML/JavaScript application remains the primary app and is not migrated to React.

## Files

- `src/components/ui/liquid-glass-button.tsx`: reusable `Button`, `LiquidButton`, and `MetalButton`.
- `src/components/ui/liquid-glass-button-demo.tsx`: interactive preview.
- `src/lib/utils.ts`: shadcn-compatible `cn()` helper.
- `src/styles/tailwind.css`: Tailwind CSS v4 import and theme tokens.
- `component-preview.html`: isolated preview entry point.

## Run

```bash
npm install
npm run dev
```

Open `/component-preview.html` in the Vite dev server to preview the component. The normal Sitework entry point remains `/`.

## Validate

```bash
npm test
npm run typecheck
npm run build
```

## Add more shadcn components

The project uses the standard `src/components/ui` and `src/lib/utils.ts` locations and the `@/*` alias. To add further shadcn components, run:

```bash
npx shadcn@latest add button
```

Review the generated component before replacing or merging it with the custom Liquid Glass variants.
