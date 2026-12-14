// SPDX-License-Identifier: Apache-2.0
// Folder Picker: a centered folder browser. It opens in navigate (normal)
// mode, where the keys in package.json apply: j/k move, l enters, h goes up,
// o opens the current folder, d creates a folder, i or / to search, Esc closes. In search mode
// typing filters, Enter goes into the highlighted folder, Esc back to navigate.
const vscode = require("vscode");
const fs = require("fs/promises");
const path = require("path");
const os = require("os");

const VISIBLE = "folderPicker.visible";
const NAVIGATING = "folderPicker.navigating";
const CREATING = "folderPicker.creating";
const DRIVES = ""; // pseudo-directory listing the Windows drives

async function listDirs(dir) {
	if (dir === DRIVES) {
		const drives = [];
		for (const letter of "ABCDEFGHIJKLMNOPQRSTUVWXYZ") {
			const root = `${letter}:\\`;
			try {
				await fs.access(root);
				drives.push(root);
			} catch {}
		}
		return drives.map((d) => ({ label: d, dir: d }));
	}
	const entries = await fs.readdir(dir, { withFileTypes: true });
	return entries
		.filter((e) => e.isDirectory())
		.map((e) => e.name)
		.sort((a, b) => a.localeCompare(b, undefined, { sensitivity: "base" }))
		.map((name) => ({ label: `$(folder) ${name}`, dir: path.join(dir, name) }));
}

// Parent folder; above a Windows drive root comes the list of drives.
function parentOf(dir) {
	if (dir === DRIVES) return DRIVES;
	const parent = path.dirname(dir);
	if (parent !== dir) return parent;
	return process.platform === "win32" ? DRIVES : dir;
}

// Start next to the current project, else in the home folder.
function startDir() {
	const folder = vscode.workspace.workspaceFolders?.[0]?.uri.fsPath;
	return folder ? path.dirname(folder) : os.homedir();
}

function activate(context) {
	let qp = null;
	let current = null;
	let newWindow = false;

	let navigating = true;
	let creating = false; // the picker is asking for a new folder name

	const newFolder = async () => {
		if (!qp || current === DRIVES || creating) return;
		creating = true;
		await vscode.commands.executeCommand("setContext", NAVIGATING, false);
		await vscode.commands.executeCommand("setContext", CREATING, true);
		qp.title = `New folder in ${current}  ·  type a name + Enter · Esc cancel`;
		qp.placeholder = "Folder name (a/b creates nested folders)";
		qp.items = [];
		qp.value = "";
	};

	// Leave the name prompt; with a name, create the folder and select it.
	const finishNewFolder = async (name) => {
		if (!creating) return;
		creating = false;
		await vscode.commands.executeCommand("setContext", CREATING, false);
		qp.placeholder = newWindow ? "Open folder in new window" : "Open folder";
		let select;
		if (name) {
			const dir = path.join(current, name);
			try {
				await fs.mkdir(dir, { recursive: true });
				select = path.join(current, name.split(/[\\/]/)[0]);
				vscode.window.setStatusBarMessage(`Created ${dir}`, 2000);
			} catch (err) {
				vscode.window.showErrorMessage(`Folder Picker: could not create ${dir} (${err.code ?? err.message})`);
			}
		}
		navigating = true;
		await show(current, select);
	};

	const setMode = async (mode) => {
		navigating = mode;
		await vscode.commands.executeCommand("setContext", NAVIGATING, navigating);
		if (!qp) return;
		const where = current === DRIVES ? "Drives" : current;
		qp.title = navigating
			? `${where}  ·  NAVIGATE  j/k move · l enter · h up · o open here · i search · Esc close`
			: `${where}  ·  SEARCH  type to filter · Enter go into · Esc to navigate`;
	};

	const show = async (dir, select) => {
		current = dir;
		qp.busy = true;
		try {
			const items = await listDirs(dir);
			if (dir !== DRIVES) {
				items.unshift(
					{ label: "$(check) Open this folder", description: dir, openHere: true },
					{ label: "../", description: parentOf(dir) || "Drives", up: true }
				);
			}
			qp.value = "";
			qp.items = items;
			const active = select && items.find((i) => i.dir === select);
			if (active) qp.activeItems = [active];
		} catch (err) {
			vscode.window.setStatusBarMessage(`Folder Picker: cannot read ${dir} (${err.code ?? err.message})`, 3000);
		}
		qp.busy = false;
		await setMode(navigating);
	};

	const openFolder = (dir) => {
		qp?.hide();
		vscode.commands.executeCommand("vscode.openFolder", vscode.Uri.file(dir), { forceNewWindow: newWindow });
	};

	const enter = (item) => {
		if (!item) return;
		if (item.openHere) openFolder(current);
		else if (item.up) show(parentOf(current), current);
		else show(item.dir);
	};

	const start = async (forceNewWindow) => {
		if (qp) return;
		newWindow = forceNewWindow;
		qp = vscode.window.createQuickPick();
		qp.placeholder = forceNewWindow ? "Open folder in new window" : "Open folder";
		qp.onDidAccept(() => (creating ? finishNewFolder(qp.value.trim()) : enter(qp.activeItems[0])));
		qp.onDidHide(() => {
			vscode.commands.executeCommand("setContext", VISIBLE, false);
			vscode.commands.executeCommand("setContext", NAVIGATING, false);
			vscode.commands.executeCommand("setContext", CREATING, false);
			creating = false;
			qp.dispose();
			qp = null;
		});
		await vscode.commands.executeCommand("workbench.action.alignQuickInputCenter").then(undefined, () => {});
		await vscode.commands.executeCommand("setContext", VISIBLE, true);
		navigating = true;
		qp.show();
		await show(startDir());
	};

	context.subscriptions.push(
		vscode.commands.registerCommand("folderPicker.open", () => start(false)),
		vscode.commands.registerCommand("folderPicker.openNewWindow", () => start(true)),
		vscode.commands.registerCommand("folderPicker.navigate", () => setMode(true)),
		vscode.commands.registerCommand("folderPicker.search", () => setMode(false)),
		vscode.commands.registerCommand("folderPicker.enter", async () => {
			const item = qp?.activeItems[0];
			if (item?.up) {
				await show(parentOf(current), current);
				await setMode(true);
			} else if (item && !item.openHere) {
				await show(item.dir);
				await setMode(true);
			}
		}),
		vscode.commands.registerCommand("folderPicker.up", async () => {
			if (!qp) return;
			const from = current;
			await show(parentOf(current), from);
			await setMode(true);
		}),
		vscode.commands.registerCommand("folderPicker.newFolder", newFolder),
		vscode.commands.registerCommand("folderPicker.cancelNewFolder", () => finishNewFolder("")),
		vscode.commands.registerCommand("folderPicker.openHere", () => {
			if (qp && current !== DRIVES) openFolder(current);
		})
	);
}

function deactivate() {}

module.exports = { activate, deactivate };
