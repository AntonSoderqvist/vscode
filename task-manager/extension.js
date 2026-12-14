// SPDX-License-Identifier: Apache-2.0
// Task Manager: a centered picker of running processes. It opens in navigate
// (normal) mode, where the keys in package.json apply: j/k move, dd kills,
// r refreshes, i or / to search, Esc closes. In search mode typing filters
// and Esc goes back to navigate. dd asks for y/n + Enter before killing.
// taskManager.attach opens the same list to attach the debugger instead:
// Enter or l attaches to the highlighted process (dd is disabled there).
// taskManager.pickProcess does the same but returns the chosen pid, for
// launch.json: "processId": "${command:taskManager.pickProcess}".
const vscode = require("vscode");
const { execFile } = require("child_process");

const VISIBLE = "taskManager.visible";
const NAVIGATING = "taskManager.navigating";
const ATTACHING = "taskManager.attaching";
const CONFIRMING = "taskManager.confirming";

const run = (file, args) =>
	new Promise((resolve, reject) =>
		execFile(file, args, { maxBuffer: 32 * 1024 * 1024, windowsHide: true }, (err, stdout) =>
			err ? reject(err) : resolve(stdout)
		)
	);

// [{ pid, name, memKB }], largest memory first
async function listProcesses() {
	const procs = [];
	if (process.platform === "win32") {
		// CSV rows: "Image Name","PID","Session Name","Session#","Mem Usage"
		const out = await run("tasklist", ["/fo", "csv", "/nh"]);
		for (const line of out.split(/\r?\n/)) {
			const cols = line.match(/"([^"]*)"/g)?.map((c) => c.slice(1, -1));
			if (!cols || cols.length < 5) continue;
			procs.push({ name: cols[0], pid: Number(cols[1]), memKB: Number(cols[4].replace(/\D/g, "")) || 0 });
		}
	} else {
		const out = await run("ps", ["-axo", "pid=,rss=,comm="]);
		for (const line of out.split("\n")) {
			const m = line.trim().match(/^(\d+)\s+(\d+)\s+(.*)$/);
			if (m) procs.push({ pid: Number(m[1]), memKB: Number(m[2]), name: m[3] });
		}
	}
	return procs.sort((a, b) => b.memKB - a.memKB);
}

const formatMem = (kb) => (kb >= 1024 * 1024 ? `${(kb / 1024 / 1024).toFixed(1)} GB` : `${(kb / 1024).toFixed(1)} MB`);

// Debug configuration for attaching to a process, chosen by its executable.
function attachConfig(item) {
	const exe = item.label.toLowerCase();
	const name = `Attach to ${item.label} (pid ${item.pid})`;
	if (/^pythonw?(\d[\d.]*)?(\.exe)?$/.test(exe)) {
		return { type: "debugpy", request: "attach", name, processId: item.pid };
	}
	if (/^node(\.exe)?$/.test(exe)) {
		return { type: "node", request: "attach", name, processId: String(item.pid) };
	}
	return process.platform === "win32"
		? { type: "cppvsdbg", request: "attach", name, processId: item.pid }
		: { type: "cppdbg", request: "attach", name, processId: String(item.pid), MIMode: process.platform === "darwin" ? "lldb" : "gdb" };
}

const toItems = (procs) =>
	procs.map((p) => ({ label: p.name, description: `pid ${p.pid} · ${formatMem(p.memKB)}`, pid: p.pid }));

function activate(context) {
	let qp = null;
	let pending = null; // { item, items, value } while a kill waits for y/n
	let attaching = false; // opened by taskManager.attach: Enter attaches the debugger
	let pickResolve = null; // opened by taskManager.pickProcess: Enter returns the pid

	const attach = async (item) => {
		if (!item) return;
		const config = attachConfig(item);
		qp.hide();
		const folder = vscode.workspace.workspaceFolders?.[0];
		const started = await vscode.debug.startDebugging(folder, config).then(undefined, (err) => {
			vscode.window.showErrorMessage(`Attach failed: ${err.message}`);
			return true;
		});
		if (!started) vscode.window.showErrorMessage(`Could not attach ${config.type} debugger to ${item.label} (pid ${item.pid})`);
	};

	const finishKill = async (confirmed) => {
		if (!pending || !qp) return;
		const { item, items, value } = pending;
		pending = null;
		await vscode.commands.executeCommand("setContext", CONFIRMING, false);
		qp.placeholder = "Search by name or pid";
		qp.value = value;
		let remaining = items;
		if (confirmed) {
			try {
				process.kill(item.pid);
				remaining = items.filter((i) => i !== item);
				vscode.window.setStatusBarMessage(`Killed ${item.label} (pid ${item.pid})`, 3000);
			} catch (err) {
				vscode.window.showErrorMessage(`Task Manager: could not kill ${item.label} (pid ${item.pid}): ${err.code ?? err.message}`);
			}
		}
		qp.items = remaining;
		const index = items.indexOf(item);
		const active = remaining.includes(item) ? item : remaining[Math.min(index, remaining.length - 1)];
		if (active) qp.activeItems = [active];
		await setMode(true);
	};

	const setMode = async (navigating) => {
		await vscode.commands.executeCommand("setContext", NAVIGATING, navigating);
		if (!qp) return;
		const what = pickResolve ? "Pick process" : attaching ? "Attach debugger" : "Tasks";
		qp.title = navigating
			? `${what} · NAVIGATE  j/k move · ${pickResolve ? "l/Enter pick" : attaching ? "l/Enter attach" : "dd kill"} · r refresh · i search · Esc close`
			: `${what} · SEARCH  type to filter · Enter ${pickResolve ? "pick" : attaching ? "attach" : ""} · Esc to navigate`.replace("Enter  · ", "");
	};

	const refresh = async () => {
		if (!qp) return;
		qp.busy = true;
		try {
			const active = qp.activeItems[0]?.pid;
			qp.items = toItems(await listProcesses());
			const keep = qp.items.find((i) => i.pid === active);
			if (keep) qp.activeItems = [keep];
		} catch (err) {
			vscode.window.showErrorMessage(`Task Manager: could not list processes (${err.message})`);
		}
		qp.busy = false;
	};

	context.subscriptions.push(
		vscode.commands.registerCommand("taskManager.show", () => open(false)),
		vscode.commands.registerCommand("taskManager.attach", () => open(true)),
		vscode.commands.registerCommand("taskManager.pickProcess", () => {
			if (qp) return undefined;
			return new Promise((resolve) => {
				pickResolve = resolve;
				open(true);
			});
		})
	);

	async function open(forAttach) {
		if (qp) return;
		attaching = forAttach;
		await vscode.commands.executeCommand("setContext", ATTACHING, attaching);
		qp = vscode.window.createQuickPick();
		qp.placeholder = "Search by name or pid";
		qp.matchOnDescription = true;
		qp.onDidAccept(() => {
			if (pending) {
				finishKill(qp.value.trim().toLowerCase() === "y");
			} else if (pickResolve) {
				const resolve = pickResolve;
				const item = qp.activeItems[0];
				pickResolve = null;
				qp.hide();
				resolve(item ? String(item.pid) : undefined);
			} else if (attaching) {
				attach(qp.activeItems[0]);
			}
		});
		qp.onDidHide(() => {
			vscode.commands.executeCommand("setContext", VISIBLE, false);
			vscode.commands.executeCommand("setContext", NAVIGATING, false);
			vscode.commands.executeCommand("setContext", CONFIRMING, false);
			vscode.commands.executeCommand("setContext", ATTACHING, false);
			pending = null;
			attaching = false;
			if (pickResolve) {
				pickResolve(undefined); // closed without picking: cancels the debug session
				pickResolve = null;
			}
			qp.dispose();
			qp = null;
		});
		await vscode.commands.executeCommand("workbench.action.alignQuickInputCenter").then(undefined, () => {});
		await vscode.commands.executeCommand("setContext", VISIBLE, true);
		await setMode(true);
		qp.show();
		await refresh();
	}

	context.subscriptions.push(

		vscode.commands.registerCommand("taskManager.navigate", () => setMode(true)),
		vscode.commands.registerCommand("taskManager.search", () => setMode(false)),
		vscode.commands.registerCommand("taskManager.refresh", refresh),

		// dd asks first: the list is emptied and the title asks "y/n + Enter";
		// Esc or anything but "y" cancels and restores the list as it was.
		vscode.commands.registerCommand("taskManager.kill", async () => {
			const item = qp?.activeItems[0];
			if (!item || pending) return;
			pending = { item, items: qp.items, value: qp.value };
			await vscode.commands.executeCommand("setContext", NAVIGATING, false);
			await vscode.commands.executeCommand("setContext", CONFIRMING, true);
			qp.title = `Kill ${item.label} (pid ${item.pid})?  y/n + Enter · Esc cancel`;
			qp.items = [];
			qp.value = "";
			qp.placeholder = "y/n";
		}),

		vscode.commands.registerCommand("taskManager.cancelKill", () => finishKill(false))
	);
}

function deactivate() {}

module.exports = { activate, deactivate };
