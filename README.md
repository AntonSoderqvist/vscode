# VS Code setup

My preferred VS Code setup: Vim keys, a minimal nvim-like UI, a Space leader menu,
and a handful of small extensions of my own. Settings and keybindings live in
`settings.json` and `keybindings.json`; marketplace extensions are listed in
[EXTENSIONS.md](EXTENSIONS.md).

## Extensions in this repository

| Folder | What it does |
| --- | --- |
| `leader-menu` | Space leader menu with nested key bindings, filtered by context (editor / explorer / scm) |
| `goto-picker` | Go to definition, references, etc.: jumps if there is one result, picker if there are several |
| `mini-harpoon` | Per-project list of marked files in a vim-navigable picker |
| `shared-terminal` | Terminal panel toggled maximized or at normal height |
| `task-manager` | Process list: search, kill, attach the debugger |
| `debug-configs` | `launch.json` configurations: run, add from templates, edit, delete |
| `cmake-build` | Pick a CMake preset or build directory and build it |
| `folder-picker` | Folder browser for opening a folder here or in a new window |

## Building

Each extension is a single `extension.js` plus `package.json`, packaged without
`vsce` or `npm install`. From this folder:

```sh
sh build-extension.sh leader-menu
code --install-extension leader-menu/leader-menu.vsix --force
```

Then reload the window. On Windows, run the script from Git Bash.

## License

[Apache 2.0](LICENSE.md)
