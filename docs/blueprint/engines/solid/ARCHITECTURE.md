# Solid Engine: Architecture

## Pipeline
A `transform` hook at the `source` stage, filtered to JSX and TSX owned by this adapter, runs the Babel preset with the environment's `generate` and `hydratable` settings; output continues through Oxc for TypeScript and define.

File ownership when React and Solid coexist is declared by include globs; overlap is an error.

## Resolution
Client environments add the `solid` condition; server environments use `solid` with server conditions, so libraries ship correct source.

## HMR and SSR
`solid-refresh` runtime wired to the Forge HMR client; `UiRenderer` implemented with `solid-js/web` streaming.

## Cost
Babel runs in the host and is the slowest path. The transform cache bounds rebuild cost; the native transform is the long-term remedy.
