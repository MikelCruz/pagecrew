# pagecrew

![A sample web page where the cursors of three agents, Linus, Grace and Alan, each frame one section and show its file name while the section changes colour and layout](docs/pagecrew.gif)

A real session: three Claude Code subagents changing three sections at the same time, at normal speed.

See your coding agents as live cursors on your localhost.

A Vite plugin for React. While Claude Code reads and edits your app, each agent shows up on the open page as a named cursor: it flies to the component, frames it with the file name, and the change appears inside the frame.

Works with Claude Code. Not affiliated with or endorsed by Anthropic.

[Try the demo](#try-it-without-agents) first: it needs neither `init` nor Claude Code.

## Install

Needs Node 20 or later, Vite 5 to 8 and React 18 or 19. Tested on macOS only (see [what has been tested](#what-has-been-tested)).

```sh
npm i -D pagecrew
```

With Vite 5, your project needs `"type": "module"` in `package.json`, or a config called `vite.config.mjs`.

Add the plugin to your `vite.config`:

```js
import react from "@vitejs/plugin-react";
import pagecrew from "pagecrew";
import { defineConfig } from "vite";

export default defineConfig({
  plugins: [react(), pagecrew()],
});
```

Add the hooks, **from the folder where you start Claude Code**:

```sh
npx pagecrew init
```

It shows the exact change to `.claude/settings.local.json` and asks before writing (`--yes` skips the question). This file is personal: keep it out of git. `node` must be available where Claude Code runs. Then start your dev server, and start or restart Claude Code.

## Try it without agents

This needs the package and the line in `vite.config`, not `init` or Claude Code. With `npm run dev` running and your app open in the browser, run this in your app's folder:

```sh
npx pagecrew demo
```

```
Three demo agents are touring your page.
```

Three cursors labelled `demo` visit component files that are on the open page, for about 10 seconds, and then leave by themselves. The demo writes no files. In a brand new app there are only one or two such files, so the frames surround most of the page, and some are tagged with the entry file, `main.jsx`.

Other answers you may get: `No running Vite server with pagecrew found here. Start your dev server first.`, `Open your app in the browser first.`, `No React components found on the open page.` and `A demo is already running.`

## How it works

- Claude Code runs a small hook script, in the background, when an agent reads, edits or writes a file and when it stops.
- The script tells your Vite dev server which file it is.
- The page finds the elements written in that file and frames them.

A cursor appears with an agent's first file, showing a name and its type, such as `Alan · Explore`. The main agent is `Ada · main`. It leaves when the agent stops, or after 60 seconds without news. After Vite restarts, the cursors come back with each agent's next step, and their names may change. A file with nothing to frame, such as a stylesheet, gets a cursor waiting at the side with the file name. A component out of view gets an arrow at the edge; the page does not scroll by itself.

## Your data

- **From the hook to your dev server**, on `127.0.0.1` only: the kind of event, the tool name (`Read`, `Edit` or `Write`), the file path, the working folder, the session id, the agent id and type, and the tool call id.
- **What the hook sees.** Claude Code hands it the whole event, which can include file contents. It passes on only the fields above. It does not read transcripts.
- **From your dev server to the page:** agent names, types and ids, and file paths relative to the project. Every page connected to the server gets them; with `--host`, that includes other devices on your network.
- **The local receiver** asks for a random token and refuses requests that come from a web page. The token is kept in `~/.cache/pagecrew`, readable only by you.
- There are no accounts, no telemetry and no runtime dependencies.

## What it changes in your project

- **In development** it wraps React's JSX runtime and, as Vite serves your `.jsx` and `.tsx` files, adds a few lines and redirects their `createElement` calls. Your files on disk are not touched. The HTML your app renders stays the same; the cursors live in one element of their own.
- **In `vite build`** nothing: the output is the same with and without the plugin.
- **Delays.** Agents write their files at once, but the page waits to show an edit until the cursor gets there, 0.7 s at most. Your own save waits up to 0.1 s, only in a file that an agent used in the last minute. If you save just as an agent announces an edit of that same file, your save can be taken for the agent's and wait up to 0.7 s. With no visible tab, or with reduced motion, nothing waits. The hooks run in the background: in one session on one Mac, no edit timed took Claude Code more than 13 ms, with the dev server running, hung or stopped (9 edits of each).
- **Hooks** go to `.claude/settings.local.json` of the folder where you run `init`. That file is rewritten as formatted JSON; your other settings are kept. Each hook holds an absolute path: after you move or rename the project, run `init` again, which replaces the old entries.

## Monorepos

Claude Code reads the hooks of the folder where it is started, so run `init` there. With npm workspaces, `npx pagecrew init` works from the root.

Without workspaces, if pagecrew is installed only in one package, `npx pagecrew init` from the root can be refused, because `npx` then runs from its cache. Run the installed copy instead:

```sh
./web/node_modules/.bin/pagecrew init
```

(`web` is the package where you installed it.) In a pnpm workspace that is refused too; install it at the root as well with `pnpm add -Dw pagecrew`, then run `npx pagecrew init`.

## Limits

- **A frame can be wrong.** It may surround an element of another file. This happens in unusual code shapes, listed below.
- **A frame can be missing.** The cursor still shows, but waits at the side. This is common for files that only pass on what they receive, only provide a context, or render only text or nothing.
- **A frame can show over something you cannot see:** a component that is only partly covered, hidden by `clip-path`, covered by a layer with `pointer-events: none`, or in the lower of two stacked modals.
- A component used only as a background behind other content may get no frame.
- A component under an invisible click catcher is treated as covered. When the copies of a component are covered, its cursor may stay at the side until the agent's next step.
- Cards that your app adds by its own state are outlined only from the next agent event.
- Changes made through Bash (`sed`, scripts, `git`) are not seen. Only `Read`, `Edit` and `Write` are.
- Agents working in another git worktree do not show up.
- Frameworks that render on the server on top of Vite, such as React Router in framework mode or TanStack Start, are not supported. This version is for apps with an `index.html`.
- It depends on React internals. If a React release changes them, frames disappear, with one warning in the console.
- Windows: `init` refuses to run, and the rest is untested.
- With Vite 5 and a project folder reached through a symbolic link, Vite needs the real folder in `server.fs.allow`, with or without pagecrew.

<details>
<summary>Code shapes with no frame or a wrong frame</summary>

**No frame.** The agent's cursor still shows, but no box is drawn around the element, when the file:

- only passes on what it was given, or only provides a context. This is on purpose;
- shows an element made by a function of a library, for example `flexRender` in a table;
- has its element copied with `cloneElement`, or built again, by itself, by another component or by a library;
- shows an element that it takes from a list or map of another file with `.map`, `.find`, `Object.values`, `Map.get` or through a variable. `ICONS[name]` and `TABS[0].body` do work;
- picks with a variable from a map or list of another file that has more than 1,000 entries;
- calls a function it was given, and shows the result next to its own elements;
- is a layout with nothing of its own around the page, such as a title followed by the page;
- takes `createElement` out of React like this: `const { createElement } = React`;
- uses a component written in a `.js` or `.ts` file, and that component shows an element written in another file;
- uses a component that mentions `process.env.NODE_ENV` and shows an element written outside of it. Only on Vite 5, 6 and 7;
- gets so much data that it cannot all be checked, for example thousands of rows that each hold the whole list.

**Wrong frame.** The box may be around an element of another file. All of these are unusual:

- A component imports a function or an element, and the same one also reaches it another way while the app runs, for example through a context.
- A component picks from an imported map or list with a variable, as in `VIEWS[kind]`, and another entry of that map or list reaches it another way.
- A function in a `.js` or `.ts` file makes elements by calling `createElement`, and it is called by a library.
- The same function is called by a component written in a `.js` or `.ts` file, or, on Vite 5, 6 and 7, by one that mentions `process.env.NODE_ENV`.
- A library takes an element and builds it again with other content inside.

</details>

## What has been tested

- Automated browser tests in Chromium on macOS, with these pairs: Vite 5 and 6 with React 18; Vite 7 and 8 with React 19; Vite 8 with React 19 and `plugin-react-swc`.
- On Node 20, only that the packed package installs, writes its hooks and receives an event (Vite 8, no browser).
- One real interactive session on one Mac (Claude Code 2.1.358 with Haiku, Vite 8, React 19, Chromium): a main agent and three subagents. Their reads and edits reached the page, each subagent's frame was on its own section, its changes showed after its cursor had arrived, and agents left when they stopped.
- Not tested: Linux, Windows, Firefox, Safari, real modal or drawer libraries, longer sessions or other models with real agents, and quitting Claude Code with Ctrl-C. The CI workflow has not run yet.

## Remove

In this order, or Vite will fail to load a config that imports a missing package:

1. In your `vite.config`, delete the line `import pagecrew from "pagecrew";` and take `pagecrew()` out of `plugins`.
2. In the folder where you ran `init`:

   ```sh
   npx pagecrew remove && npm uninstall pagecrew
   ```

If there was no settings file before `init`, `remove` leaves an empty one (`{}`).

**Monorepo.** Edit `vite.config` first, as above. Then run one of these from the root, where `web` is the package where you installed pagecrew.

With npm workspaces:

```sh
npx pagecrew remove && npm uninstall pagecrew -w web
```

With npm without workspaces:

```sh
./web/node_modules/.bin/pagecrew remove && (cd web && npm uninstall pagecrew)
```

With pnpm, installed in `web` and at the root:

```sh
npx pagecrew remove && pnpm remove -w pagecrew && (cd web && pnpm remove pagecrew)
```

## License

[MIT](LICENSE)
