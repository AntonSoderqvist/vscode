// SPDX-License-Identifier: Apache-2.0
// Shared Terminal: VS Code's own terminal panel, toggled at two sizes,
// like the toggleable terminals in ~/.nvim/lua/config/terminal.lua:
//   "full"  - the panel maximized over the editor area
//   "half"  - the panel at its normal (remembered) height
//   "panel" - toggle the panel, keeping its current size
// Toggling the size that's showing hides the panel; the other size resizes it.
//
// Extensions can't read whether the panel is open or maximized, so this keeps
// its own record. "workbench.panel.opensMaximized": "never" (settings.json)
// makes the panel always reopen at normal height, which keeps that in step.
const vscode = require("vscode");

function activate(context) {
	let shown = null; // null (hidden), "full" or "half"

	const run = (command) => vscode.commands.executeCommand(command);

	const hide = async () => {
		await run("workbench.action.closePanel");
		shown = null;
	};

	// Focus the terminal, opening the panel and a default terminal if needed.
	const show = async (size) => {
		const wasFull = shown === "full";
		await run("workbench.action.terminal.focus");
		if ((size === "full") !== wasFull) await run("workbench.action.toggleMaximizedPanel");
		shown = size;
	};

	context.subscriptions.push(
		vscode.commands.registerCommand("sharedTerminal.toggle", async (size = "panel") => {
			if (size === "panel") {
				if (shown) await hide();
				else await show("half");
			} else if (shown === size) {
				await hide();
			} else {
				await show(size);
			}
		})
	);
}

function deactivate() {}

module.exports = { activate, deactivate };
