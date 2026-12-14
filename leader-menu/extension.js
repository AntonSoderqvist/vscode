// SPDX-License-Identifier: Apache-2.0
// Leader Menu: a centered picker of the bindings in "leaderMenu.bindings".
// Every typed character is a menu key: it runs the item's command(s) or opens
// its submenu. Backspace goes up a level, Esc closes. leaderMenu.show takes a
// context name ("editor" when omitted) and shows only items whose "in" list
// includes it, so one menu serves the editor, explorer, source control, etc.
const vscode = require("vscode");

const VISIBLE = "leaderMenu.visible";
const DEFAULT_CONTEXT = "editor";

// Items for one level: filtered to the context, first item per key wins,
// sorted by key with lowercase before uppercase (d, D, e, ...).
function levelItems(bindings, context) {
	const seen = new Set();
	const items = [];
	for (const b of bindings ?? []) {
		if (!b?.key || seen.has(b.key)) continue;
		if (Array.isArray(b.in) && !b.in.includes(context)) continue;
		seen.add(b.key);
		items.push({ label: b.key, description: b.name ?? "", alwaysShow: true, binding: b });
	}
	const rank = (k) => [k.toLowerCase(), k === k.toLowerCase() ? 0 : 1];
	return items.sort((a, b) => {
		const [ka, ca] = rank(a.label);
		const [kb, cb] = rank(b.label);
		return ka < kb ? -1 : ka > kb ? 1 : ca - cb;
	});
}

async function run(binding) {
	if (binding.type === "commands") {
		const args = Array.isArray(binding.args) ? binding.args : [];
		for (const [i, command] of (binding.commands ?? []).entries()) {
			await vscode.commands.executeCommand(command, ...(args[i] === undefined ? [] : [args[i]]));
		}
	} else if (binding.command) {
		await vscode.commands.executeCommand(binding.command, ...(binding.args === undefined ? [] : [binding.args]));
	}
}

function activate(context) {
	let qp = null;
	let stack = []; // [{ key, name, items }] from the root down to the shown level
	let menuContext = DEFAULT_CONTEXT;

	const render = () => {
		const level = stack[stack.length - 1];
		const path = stack.slice(1).map((l) => l.key).join(" ");
		qp.title = path ? `SPC ${path}  ${level.name}` : "SPC";
		qp.items = level.items;
		qp.value = "";
	};

	const choose = async (item) => {
		if (!item) return;
		const b = item.binding;
		if (b.type === "bindings") {
			stack.push({ key: b.key, name: b.name ?? "", items: levelItems(b.bindings, menuContext) });
			render();
			return;
		}
		qp.hide();
		await run(b).then(undefined, (err) => vscode.window.showErrorMessage(`Leader menu: ${err.message}`));
	};

	const show = (arg) => {
		qp?.hide();
		// arg is a context name, or (like which-key) an inline array of bindings
		menuContext = typeof arg === "string" ? arg : DEFAULT_CONTEXT;
		const root = Array.isArray(arg) ? arg : vscode.workspace.getConfiguration("leaderMenu").get("bindings");
		stack = [{ key: "", name: "", items: levelItems(root, menuContext) }];

		const picker = vscode.window.createQuickPick();
		qp = picker;
		picker.placeholder = "Press a key · Backspace up · Esc close";
		picker.matchOnDescription = false;
		picker.onDidChangeValue((value) => {
			if (!value) return;
			const key = value[0];
			picker.value = "";
			choose(stack[stack.length - 1].items.find((i) => i.label === key));
		});
		picker.onDidAccept(() => choose(picker.activeItems[0]));
		picker.onDidHide(() => {
			picker.dispose();
			if (qp === picker) {
				qp = null;
				vscode.commands.executeCommand("setContext", VISIBLE, false);
			}
		});
		render();
		picker.show();
		vscode.commands.executeCommand("setContext", VISIBLE, true);
	};

	context.subscriptions.push(
		vscode.commands.registerCommand("leaderMenu.show", show),
		vscode.commands.registerCommand("leaderMenu.back", () => {
			if (!qp || stack.length < 2) return;
			stack.pop();
			render();
		})
	);
}

function deactivate() {}

module.exports = { activate, deactivate };
