/*
    Runs the alignment and tree programs, so the page stays responsive.
    Message in:  { tool, args, files: { name: text }, want: [names] }   or   { tool: "distance", seqs, options }
    Message out: { log } while it runs, { progress }, and then { files } or { result } or { error }
*/

importScripts("nj.js");
const TOOLS = { clustalo: "createClustalO", clustalw: "createClustalW", fasttree: "createFastTree" };

onmessage = async ({ data }) => {
    const log = [];
    try {
        if (data.tool === "distance") {
            let last = 0;
            const result = distanceTree(data.seqs, data.options, p => { if (Date.now() - last > 100) { last = Date.now(); postMessage({ progress: p }); } });
            postMessage({ result });
            return;
        }
        importScripts(`../engines/${data.tool}.js`);
        const say = s => { log.push(s); postMessage({ log: s }); };
        const m = await self[TOOLS[data.tool]]({ print: say, printErr: say, locateFile: f => `../engines/${f}` });
        for (const [name, text] of Object.entries(data.files)) m.FS.writeFile(name, text);
        let code = 0;
        try { code = m.callMain(data.args); } catch (e) { if (e.name !== "ExitStatus") throw e; code = e.status; }
        const files = {};
        for (const name of data.want) try { files[name] = m.FS.readFile(name, { encoding: "utf8" }); } catch { /* checked below */ }
        if (!files[data.want[0]]) throw new Error(log.filter(l => /error|fatal|cannot|memory/i.test(l)).pop() || `the program stopped with code ${code}`);
        postMessage({ files });
    } catch (e) {
        postMessage({ error: /memory|allocat/i.test(e.message || e) ? "There was not enough memory for this. Try fewer or shorter sequences." : String(e.message || e) });
    }
};
