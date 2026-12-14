// SPDX-License-Identifier: Apache-2.0
// Go-to Picker: ask the language server for locations; open the file directly
// when there's one, otherwise choose from a centered picker (j/k/l/h, see
// package.json) instead of VS Code's inline peek view.
const vscode = require("vscode");
const path = require("path");

const CONTEXT_KEY = "gotoPicker.visible";

const PROVIDERS = {
	definition: ["vscode.executeDefinitionProvider", "definition"],
	declaration: ["vscode.executeDeclarationProvider", "declaration"],
	typeDefinition: ["vscode.executeTypeDefinitionProvider", "type definition"],
	implementation: ["vscode.executeImplementationProvider", "implementation"],
	references: ["vscode.executeReferenceProvider", "references"],
};

// Providers return either Location or LocationLink.
const normalize = (loc) =>
	loc.targetUri
		? { uri: loc.targetUri, range: loc.targetSelectionRange ?? loc.targetRange }
		: { uri: loc.uri, range: loc.range };

// Cursor at the start of the symbol; selecting the range would put Vim in visual mode.
const open = (loc) =>
	vscode.window.showTextDocument(loc.uri, { selection: new vscode.Range(loc.range.start, loc.range.start) });

async function toItems(locations) {
	return Promise.all(
		locations.map(async (loc) => {
			let text = "";
			try {
				const doc = await vscode.workspace.openTextDocument(loc.uri);
				text = doc.lineAt(loc.range.start.line).text.trim();
			} catch {}
			const rel = vscode.workspace.asRelativePath(loc.uri, false);
			return {
				label: `${path.basename(loc.uri.fsPath)}:${loc.range.start.line + 1}`,
				description: path.dirname(rel).replace(/^\.$/, ""),
				detail: text,
				loc,
			};
		})
	);
}

async function pick(title, locations) {
	const qp = vscode.window.createQuickPick();
	qp.title = `${title} (${locations.length})`;
	qp.placeholder = "j/k move · l/Enter open · h/Esc close";
	qp.matchOnDescription = true;
	qp.matchOnDetail = true;
	qp.busy = true;
	qp.onDidAccept(() => {
		const item = qp.activeItems[0];
		qp.hide();
		if (item) open(item.loc);
	});
	qp.onDidHide(() => {
		vscode.commands.executeCommand("setContext", CONTEXT_KEY, false);
		qp.dispose();
	});
	await vscode.commands.executeCommand("workbench.action.alignQuickInputCenter").then(undefined, () => {});
	await vscode.commands.executeCommand("setContext", CONTEXT_KEY, true);
	qp.show();
	qp.items = await toItems(locations);
	qp.busy = false;
}

async function locate(command, uri, position) {
	const results = (await vscode.commands.executeCommand(command, uri, position)) ?? [];
	const seen = new Set();
	return results.map(normalize).filter((loc) => {
		const key = `${loc.uri}:${loc.range.start.line}:${loc.range.start.character}`;
		return seen.has(key) ? false : seen.add(key);
	});
}

const C_FAMILY = new Set(["c", "cpp", "cuda-cpp", "objective-c", "objective-cpp"]);

// C/C++ declaration vs definition: does a body ("{") come before the ";"?
// Parentheses are skipped so default arguments like "= {}" don't count.
function hasBody(doc, position) {
	const text = doc.getText(new vscode.Range(position, doc.positionAt(doc.offsetAt(position) + 4000)));
	let depth = 0;
	for (const ch of text) {
		if (ch === "(") depth++;
		else if (ch === ")") depth = Math.max(0, depth - 1);
		else if (depth === 0 && ch === "{") return true;
		else if (depth === 0 && ch === ";") return false;
	}
	return false;
}

// The C/C++ language servers toggle: definition on a definition jumps to the
// declaration, and declaration on a declaration jumps to the definition.
// Detect that (the target points straight back at the cursor) and stay put
// when the cursor is already on what was asked for.
async function alreadyThere(kind, command, doc, position, target) {
	if (!C_FAMILY.has(doc.languageId) || (kind !== "definition" && kind !== "declaration")) return false;
	const back = await locate(command, target.uri, target.range.start);
	const pointsBack = back.some(
		(loc) => loc.uri.toString() === doc.uri.toString() && loc.range.contains(position)
	);
	if (!pointsBack) return false;
	return hasBody(doc, position) === (kind === "definition");
}

async function goTo(kind) {
	const editor = vscode.window.activeTextEditor;
	if (!editor) return;
	const [command, title] = PROVIDERS[kind];
	const { document, selection } = editor;
	const locations = await locate(command, document.uri, selection.active);

	if (
		locations.length === 1 &&
		(await alreadyThere(kind, command, document, selection.active, locations[0]))
	) {
		vscode.window.setStatusBarMessage(`Already at the ${title}`, 2000);
	} else if (locations.length === 0) {
		vscode.window.setStatusBarMessage(`No ${title} found`, 2000);
	} else if (locations.length === 1) {
		await open(locations[0]);
	} else {
		await pick(title[0].toUpperCase() + title.slice(1), locations);
	}
}

function activate(context) {
	for (const kind of Object.keys(PROVIDERS)) {
		context.subscriptions.push(vscode.commands.registerCommand(`gotoPicker.${kind}`, () => goTo(kind)));
	}
}

function deactivate() {}

module.exports = { activate, deactivate };
