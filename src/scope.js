// scope.js — the names a spec can use without importing anything.
//
// This mirrors the docs site's live-example scope (elicitjs-docs/lib/elicitScope.ts)
// so every docs example runs here unchanged, and code the server validates pastes
// straight into the docs playground. Marks, elements, constraints and the universal
// edits are spread bare (`barY`, `axisX`, `clamp`, `move`); the scoped edit
// families stay under `edit.*` (`edit.line.draw()`), because several share a name
// with a mark or an element.
//
// `createScope` must stay SELF-CONTAINED (no imports, no closure over module
// state): the HTML exporter inlines its source text into the page, so the browser
// builds exactly the same scope as the headless runtime.

/**
 * @param {any} E   the elicitjs module namespace
 * @param {any} d3  the d3 module namespace
 * @param {Record<string, any>} [extra] more names (data sets, `mount`)
 */
export function createScope(E, d3, extra) {
    const held = ['line', 'axis', 'legend', 'stack', 'geo', 'waffle', 'trend', 'network', 'when'];
    const universalEdits = {};
    for (const k of Object.keys(E.edit)) if (held.indexOf(k) < 0) universalEdits[k] = E.edit[k];
    return Object.assign(
        {},
        E.plot,
        E.elements,
        E.constraints,
        universalEdits,
        {
            Elicit: E.Elicit,
            plot: E.plot,
            elements: E.elements,
            edit: E.edit,
            constraints: E.constraints,
            guides: E.guides,
            widgets: E.widgets,
            format: E.format,
            authoring: E.authoring,
            when: E.edit.when,
            themes: E.themes,
            setTheme: E.setTheme,
            resolveTheme: E.resolveTheme,
            D3Renderer: E.D3Renderer,
            CanvasRenderer: E.CanvasRenderer,
            noteBox: E.authoring && E.authoring.noteBox,
            d3: d3,
        },
        extra || {},
    );
}
