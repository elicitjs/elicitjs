// scope.js — the names spec code can use without importing anything.
//
// The same scope as the docs site's live examples (apps/docs/lib/elicitScope.ts),
// so every docs example runs here unchanged. Marks, elements, constraints and the
// universal edits are bare (`barY`, `axisX`, `clamp`, `move`). The scoped edit
// families (every member of `edit` that is not a function) stay under `edit.*`.
//
// `createScope` must stay SELF-CONTAINED (no imports, no closure over module
// state): the HTML exporter inlines its source into the page.

/**
 * @param {any} E        the elicitjs module namespace
 * @param {any} d3       the d3 module namespace
 * @param {Record<string, any>} [extra]  more names (`mount`, data sets)
 * @param {any} [grammar]  the namespaces to spread: the library's, or a recorder's
 */
export function createScope(E, d3, extra, grammar) {
    const g = grammar || E;
    const universalEdits = {};
    for (const k of Object.keys(g.edit)) if (typeof g.edit[k] === 'function') universalEdits[k] = g.edit[k];
    return Object.assign(
        {},
        g.plot,
        g.elements,
        g.constraints,
        universalEdits,
        {
            Elicit: E.Elicit,
            compile: E.compile,
            registerFunction: E.registerFunction,
            recorder: E.recorder,
            plot: g.plot,
            elements: g.elements,
            edit: g.edit,
            when: g.edit.when,
            constraints: g.constraints,
            layout: g.layout,
            guides: g.guides,
            looks: g.looks,
            ui: E.ui,
            widgets: g.widgets,
            format: g.format,
            authoring: E.authoring,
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
