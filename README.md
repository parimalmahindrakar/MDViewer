# md-viewer

A Claude Code plugin that adds a `/md` command. It opens a pane beside the chat that lists the `.md` files in your project and renders the one you pick as formatted markdown (tables, code blocks, links), instead of raw text.

## Install

```
/plugin install md-viewer --marketplace <your-github-user>/md-viewer
```

## Use

Run `/md` in a session that is in your project folder, then click a file in the list.

## Develop

Load it from a local checkout:

```
claude --plugin-dir <path-to>/md-viewer
```

Validate it:

```
claude plugin validate .
```

The UI lives in `hooks/register.tsx`, in the `ui.render` hook.

## License

MIT
