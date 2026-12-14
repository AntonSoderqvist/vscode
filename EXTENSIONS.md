# Extensions

The extensions this VS Code setup uses.

## Own extensions (this repository)

Each one is a single `extension.js`. Build and install it with
`sh build-extension.sh <folder>` and then `code --install-extension <folder>/<folder>.vsix --force`.

| Folder | Extension | What it does | Opened with |
| --- | --- | --- | --- |
| `leader-menu` | anton.leader-menu | Space leader menu: nested key bindings from `leaderMenu.bindings`, filtered by context (editor / explorer / scm) | Space |
| `goto-picker` | anton.goto-picker | Go to definition, references, etc.: jumps if there is one result, centered picker if there are several | `gd`, `gD`, `grr`, `gri`, Space d |
| `mini-harpoon` | anton.mini-harpoon | Per-project list of marked files in a vim-navigable picker | Space h |
| `shared-terminal` | anton.shared-terminal | Terminal panel toggled maximized or at normal height | Ctrl+T, Space t |
| `task-manager` | anton.task-manager | Process list: search, kill, attach the debugger | Space m, Space b a |
| `debug-configs` | anton.debug-configs | `launch.json` configurations: run, add from templates, edit, delete | Space b l |
| `cmake-build` | anton.cmake-build | Pick a CMake preset or build directory and build it | Space c b, Space c l |
| `folder-picker` | anton.folder-picker | Folder browser for opening a folder here or in a new window | Ctrl+Shift+O, Ctrl+Shift+N |

## Marketplace extensions

### Core of the setup

| Extension | Why |
| --- | --- |
| [vscodevim.vim](https://marketplace.visualstudio.com/items?itemName=vscodevim.vim) | Vim editing; the leader menu, `gd`/`grr` keys and debugger keys depend on its normal mode |
| [andreilucaci.everforest-pro](https://marketplace.visualstudio.com/items?itemName=andreilucaci.everforest-pro) | Color theme (Everforest Pro Dark) |

### Used by the own extensions

| Extension | Used for |
| --- | --- |
| [ms-vscode.cpptools](https://marketplace.visualstudio.com/items?itemName=ms-vscode.cpptools) | C/C++ language support; `cppvsdbg`/`cppdbg` debuggers for task-manager attach and debug-configs |
| [ms-python.debugpy](https://marketplace.visualstudio.com/items?itemName=ms-python.debugpy) | Python debugger for task-manager attach and debug-configs |
| [ms-vscode.cmake-tools](https://marketplace.visualstudio.com/items?itemName=ms-vscode.cmake-tools) | CMake support alongside cmake-build |

### Language support and tools

| Extension | Purpose |
| --- | --- |
| [ms-vscode.cpptools-extension-pack](https://marketplace.visualstudio.com/items?itemName=ms-vscode.cpptools-extension-pack) | C/C++ extension pack |
| [ms-vscode.cpptools-themes](https://marketplace.visualstudio.com/items?itemName=ms-vscode.cpptools-themes) | C/C++ themes (part of the pack) |
| [ms-vscode.cpp-devtools](https://marketplace.visualstudio.com/items?itemName=ms-vscode.cpp-devtools) | C/C++ dev tools |
| [ms-python.python](https://marketplace.visualstudio.com/items?itemName=ms-python.python) | Python |
| [ms-python.vscode-pylance](https://marketplace.visualstudio.com/items?itemName=ms-python.vscode-pylance) | Python language server |
| [ms-python.vscode-python-envs](https://marketplace.visualstudio.com/items?itemName=ms-python.vscode-python-envs) | Python environments |
| [svelte.svelte-vscode](https://marketplace.visualstudio.com/items?itemName=svelte.svelte-vscode) | Svelte |
| [ms-azuretools.vscode-containers](https://marketplace.visualstudio.com/items?itemName=ms-azuretools.vscode-containers) | Containers / Docker |
| [mechatroner.rainbow-csv](https://marketplace.visualstudio.com/items?itemName=mechatroner.rainbow-csv) | CSV highlighting |
| [yzhang.markdown-all-in-one](https://marketplace.visualstudio.com/items?itemName=yzhang.markdown-all-in-one) | Markdown editing |

## Install the marketplace extensions

```sh
code --install-extension vscodevim.vim
code --install-extension andreilucaci.everforest-pro
code --install-extension ms-vscode.cpptools-extension-pack
code --install-extension ms-vscode.cpp-devtools
code --install-extension ms-python.python
code --install-extension ms-python.vscode-python-envs
code --install-extension svelte.svelte-vscode
code --install-extension ms-azuretools.vscode-containers
code --install-extension mechatroner.rainbow-csv
code --install-extension yzhang.markdown-all-in-one
```

The C/C++ pack brings in cpptools, cpptools-themes and cmake-tools; the Python
extension brings in Pylance and debugpy.
