// SPDX-License-Identifier: Apache-2.0
// Mini Harpoon: a per-project list of files, shown in a centered picker.
// Vim-style keys for the picker (j/k/l/h, dd) are contributed in package.json
// and only apply while the context key "miniHarpoon.pickerVisible" is set.
const vscode = require("vscode");
const path = require("path");

const STATE_KEY = "miniHarpoon.files";
const CONTEXT_KEY = "miniHarpoon.pickerVisible";

// Version 0.0.1 kept the list in an editable "harpoon" file. A tab of it left
// open (with unsaved edits restored by hot exit) prompts to save on every
// window close, so discard any such tab and delete the file.
async function removeLegacyListFile(context) {
	const legacy = vscode.Uri.joinPath(context.globalStorageUri, "harpoon");
	for (const group of vscode.window.tabGroups.all) {
		for (const tab of group.tabs) {
			if (tab.input?.uri?.toString() !== legacy.toString()) continue;
			try {
				await vscode.window.showTextDocument(tab.input.uri, { viewColumn: group.viewColumn });
				await vscode.commands.executeCommand("workbench.action.revertAndCloseActiveEditor");
			} catch {}
		}
	}
	try {
		await vscode.workspace.fs.delete(legacy);
	} catch {}
}

function activate(context) {
	removeLegacyListFile(context);
	const getFiles = () => context.workspaceState.get(STATE_KEY, []);
	const setFiles = (files) => context.workspaceState.update(STATE_KEY, files);
	let picker = null;

	const openFile = async (file) => {
		try {
			await vscode.window.showTextDocument(vscode.Uri.file(file));
		} catch {
			vscode.window.showErrorMessage(`Mini Harpoon: cannot open ${file}`);
		}
	};

	const toItems = (files) =>
		files.map((file, i) => ({
			label: `${i + 1}  ${path.basename(file)}`,
			description: path.dirname(vscode.workspace.asRelativePath(file, false)).replace(/^\.$/, ""),
			file,
		}));

	// Pickers are centered everywhere; re-apply in case the alignment was reset.
	const center = () =>
		vscode.commands.executeCommand("workbench.action.alignQuickInputCenter").then(undefined, () => {});

	const notify = (msg) => vscode.window.setStatusBarMessage(`Harpoon: ${msg}`, 2000);

	const add = async (paths) => {
		const files = getFiles();
		const added = paths.filter((p) => !files.includes(p));
		await setFiles([...files, ...added]);
		if (paths.length) notify(`added ${paths.map((p) => path.basename(p)).join(", ")}`);
	};

	const remove = async (paths) => {
		await setFiles(getFiles().filter((f) => !paths.includes(f)));
		if (paths.length) notify(`removed ${paths.map((p) => path.basename(p)).join(", ")}`);
	};

	const currentFile = () => {
		const doc = vscode.window.activeTextEditor?.document;
		return doc && doc.uri.scheme === "file" ? [doc.uri.fsPath] : [];
	};

	// Files selected in the explorer. There's no API for the explorer selection,
	// so copy its path(s) and restore the clipboard afterwards.
	const explorerFiles = async () => {
		const saved = await vscode.env.clipboard.readText();
		await vscode.env.clipboard.writeText("");
		await vscode.commands.executeCommand("copyFilePath");
		const copied = await vscode.env.clipboard.readText();
		await vscode.env.clipboard.writeText(saved);
		const files = [];
		for (const p of copied.split(/\r?\n/).filter(Boolean)) {
			try {
				const stat = await vscode.workspace.fs.stat(vscode.Uri.file(p));
				if (stat.type & vscode.FileType.File) files.push(p);
			} catch {}
		}
		if (!files.length) notify("not a file");
		return files;
	};

	context.subscriptions.push(
		vscode.commands.registerCommand("miniHarpoon.add", async () => add(currentFile())),
		vscode.commands.registerCommand("miniHarpoon.remove", async () => remove(currentFile())),
		vscode.commands.registerCommand("miniHarpoon.addFromExplorer", async () => add(await explorerFiles())),
		vscode.commands.registerCommand("miniHarpoon.removeFromExplorer", async () => remove(await explorerFiles())),

		vscode.commands.registerCommand("miniHarpoon.list", async () => {
			const files = getFiles();
			const qp = vscode.window.createQuickPick();
			qp.title = "Harpoon";
			qp.placeholder = files.length
				? "j/k move · l/Enter open · dd remove · h/Esc close"
				: "No files yet: Space h a adds the current file";
			qp.items = toItems(files);
			qp.onDidAccept(() => {
				const item = qp.activeItems[0];
				qp.hide();
				if (item) openFile(item.file);
			});
			qp.onDidHide(() => {
				picker = null;
				vscode.commands.executeCommand("setContext", CONTEXT_KEY, false);
				qp.dispose();
			});
			picker = qp;
			await center();
			await vscode.commands.executeCommand("setContext", CONTEXT_KEY, true);
			qp.show();
		}),

		vscode.commands.registerCommand("miniHarpoon.removeActive", async () => {
			const qp = picker;
			const item = qp?.activeItems[0];
			if (!item) return;
			const index = qp.items.indexOf(item);
			const files = getFiles().filter((f) => f !== item.file);
			await setFiles(files);
			if (files.length === 0) {
				qp.hide();
				return;
			}
			qp.items = toItems(files);
			qp.activeItems = [qp.items[Math.min(index, qp.items.length - 1)]];
		}),

		vscode.commands.registerCommand("miniHarpoon.goto", async (n) => {
			const file = getFiles()[Number(n) - 1];
			if (file) await openFile(file);
		})
	);
}

function deactivate() {}

module.exports = { activate, deactivate };
