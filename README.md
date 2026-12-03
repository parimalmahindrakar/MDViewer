# md-viewer

A Claude Code plugin that adds a `/md` command. It starts a small local web server for your project and shows the project's `.md` files, rendered as formatted markdown (tables, code blocks, diagrams, links), in your browser instead of as raw text.

## Install

```
/plugin marketplace add parimalmahindrakar/md-viewer
/plugin install md-viewer@md-viewer
```

Requires Node 18 or newer on your PATH.

## Use

Run `/md` in a session that is in your project folder. Claude replies with a local address (`http://127.0.0.1:4747` or a free port). Open it in your browser and pick a file. The viewer is read-only and only serves files inside the project folder.

## Develop

Load it from a local checkout:

```
claude --plugin-dir <path-to>/md-viewer
```

Validate it:

```
claude plugin validate .
```

The `/md` command is registered in `hooks/register.tsx`. The server is `server/server.mjs` and the browser UI is in `web/`.

## License

MIT
