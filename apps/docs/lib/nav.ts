import type { NavGroup } from "./types";

export const SITE: NavGroup[] = [
  {
    group: "Start",
    pages: [
      { href: "/start", title: "Getting started" },
      { href: "/start/agents", title: "Coding agents" },
      { href: "/concepts", title: "Core concepts" },
    ],
  },
  {
    group: "Data",
    chips: true,
    pages: [
      { href: "/schema", title: "Data schema", chip: "Schema" },
      { href: "/structure", title: "Structure: networks and hierarchies", chip: "Structure" },
      { href: "/scales", title: "Scales & channels", chip: "Scales" },
      { href: "/constraints", title: "Constraints", chip: "Constraints" },
      { href: "/layout", title: "Layout", chip: "Layout" },
      { href: "/dataset", title: "Datasets & linked charts", chip: "Linked charts" },
    ],
  },
  {
    group: "Marks",
    chips: true,
    pages: [
      { href: "/marks/bar", title: "Bar", heading: "Basic" },
      { href: "/marks/rect", title: "Rect" },
      { href: "/marks/tick", title: "Tick" },
      { href: "/marks/point", title: "Point & Dot", chip: "Point" },
      { href: "/marks/line", title: "Line" },
      { href: "/marks/area", title: "Area" },
      { href: "/marks/text", title: "Text" },
      { href: "/marks/symbol", title: "Symbol & Emoji", chip: "Symbol" },
      { href: "/marks/shape", title: "Shape (pictograms)", chip: "Shape" },
      { href: "/marks/track", title: "Track (length along a route)", chip: "Track" },
      { href: "/marks/image", title: "Image" },
      { href: "/marks/ellipse", title: "Ellipse" },
      { href: "/marks/curve", title: "Curve" },
      { href: "/marks/arc", title: "Arc · Pie · Donut", chip: "Arc" },
      { href: "/marks/waffle", title: "Waffle" },
      { href: "/marks/dotstack", title: "Stacked dots", chip: "Dotstack" },
      { href: "/marks/trend", title: "Trend + Band", chip: "Trend" },
      { href: "/marks/needle", title: "Needle" },
      { href: "/marks/composite", title: "Composite & glyph boxes", chip: "Composite", heading: "Composite" },
      { href: "/marks/face", title: "Face (emotion)", chip: "Face" },
      { href: "/marks/sticker", title: "Sticker" },
      { href: "/marks/axes", title: "Axis, Grid & Rule", chip: "Axis & Grid", heading: "Chart parts" },
      { href: "/marks/axis-radial", title: "Radial axis", chip: "Radial axis" },
      { href: "/marks/legend", title: "Legend" },
    ],
  },
  {
    group: "Network",
    chips: true,
    pages: [
      { href: "/marks/network", title: "Network (nodes & links)", chip: "Overview" },
      { href: "/marks/network/types", title: "Network types", chip: "Types" },
      { href: "/marks/network/drawing", title: "Drawing nodes", chip: "Nodes" },
      { href: "/marks/network/links", title: "Drawing links", chip: "Links" },
      { href: "/marks/network/ports", title: "Ports and routing", chip: "Ports" },
      { href: "/marks/network/editing", title: "Editing a network", chip: "Editing" },
      { href: "/marks/network/layouts", title: "Network layouts", chip: "Layouts" },
      { href: "/marks/network/ui", title: "Network UI", chip: "UI" },
    ],
  },
  {
    group: "Hierarchy",
    chips: true,
    pages: [
      { href: "/marks/hierarchy", title: "Hierarchy (nested nodes)", chip: "Overview" },
      { href: "/marks/hierarchy/containers", title: "Containers", chip: "Containers" },
      { href: "/marks/hierarchy/arrange", title: "Arranging contents", chip: "Arranging" },
      { href: "/marks/hierarchy/editing", title: "Editing a hierarchy", chip: "Editing" },
      { href: "/marks/hierarchy/fold", title: "Folding", chip: "Folding" },
      { href: "/marks/hierarchy/ui", title: "Hierarchy UI", chip: "UI" },
    ],
  },
  {
    group: "Sets",
    chips: true,
    pages: [
      { href: "/marks/sets", title: "Sets (overlapping containers)", chip: "Overview" },
      { href: "/marks/sets/containers", title: "Containers & shapes", chip: "Containers" },
      { href: "/marks/sets/arrange", title: "Arranging & labels", chip: "Arranging" },
      { href: "/marks/sets/editing", title: "Editing sets", chip: "Editing" },
      { href: "/marks/sets/ui", title: "Sets UI", chip: "UI" },
    ],
  },
  {
    group: "Geo",
    chips: true,
    pages: [
      { href: "/marks/geo", title: "Geo: projections and basemaps", chip: "Basemaps" },
      { href: "/marks/geo/points", title: "Points and labels", chip: "Points" },
      { href: "/marks/geo/shapes", title: "Lines and areas", chip: "Lines & areas" },
    ],
  },
  {
    group: "Walkthroughs",
    chips: true,
    pages: [
      { href: "/diagrams", title: "Diagrams: flowcharts, data models and more", chip: "Diagrams" },
      { href: "/case-studies/glyphs", title: "Face, plant, hourglass", chip: "Glyphs" },
      { href: "/case-studies/du-bois-wrapped", title: "Du Bois's wrapped bars", chip: "Du Bois wrapped" },
      { href: "/case-studies/du-bois-spiral", title: "Du Bois's coil and spiral", chip: "Du Bois spiral" },
    ],
  },
  {
    group: "Guides",
    chips: true,
    pages: [
      { href: "/guides", title: "Overview", chip: "Overview" },
      { href: "/guides/edit", title: "Edit guides", chip: "Edit guides" },
      { href: "/guides/rules", title: "Rules, regions & counts", chip: "Rules" },
      { href: "/guides/tooltips", title: "Tooltips & crosshair", chip: "Tooltips" },
      { href: "/guides/annotate", title: "Annotations", chip: "Annotate" },
    ],
  },
  {
    group: "Editing",
    chips: true,
    pages: [
      { href: "/editing", title: "Overview", chip: "Overview" },
      { href: "/editing/gestures", title: "Gestures", chip: "Gestures" },
      { href: "/editing/sweep", title: "Paths & sweeps", chip: "Sweeps" },
      { href: "/editing/handles", title: "Handles", chip: "Handles" },
      { href: "/editing/existence", title: "Adding, removing & locking rows", chip: "Add & remove" },
      { href: "/editing/selection", title: "Selection", chip: "Selection" },
      { href: "/editing/probe", title: "Probe & stages", chip: "Probe" },
      { href: "/editing/axis", title: "Axes and view: rescale, zoom & pan", chip: "Zoom & pan" },
      { href: "/editing/legend", title: "Legend pickers", chip: "Pickers" },
      { href: "/editing/history", title: "History & undo", chip: "Undo" },
      { href: "/editing/external-controls", title: "External controls", chip: "Controls" },
    ],
  },
  {
    group: "UI layer",
    chips: true,
    pages: [
      { href: "/ui", title: "Menus, icons & handles", chip: "Menus & icons" },
    ],
  },
  {
    group: "Appearance",
    chips: true,
    pages: [
      { href: "/theming", title: "Theming & style", chip: "Theming" },
      { href: "/theming/themes", title: "Named themes", chip: "Themes" },
      { href: "/looks", title: "Looks (experimental)", chip: "Looks" },
      { href: "/effects", title: "Hover & selection effects", chip: "Effects" },
      { href: "/sizing", title: "Responsive sizing", chip: "Sizing" },
      { href: "/mobile", title: "Mobile & touch", chip: "Mobile" },
    ],
  },
  {
    group: "Widgets",
    pages: [
      { href: "/widgets", title: "Survey instruments" },
      { href: "/widgets/diagrams", title: "Diagrams" },
    ],
  },
  {
    group: "Advanced & reference",
    pages: [
      { href: "/json", title: "JSON specs" },
      { href: "/warnings", title: "Warnings" },
      { href: "/renderers", title: "Renderers (SVG · Canvas)" },
      { href: "/authoring", title: "Custom marks (Authoring SDK)" },
      { href: "/concepts/contracts", title: "Mark & element contracts" },
      { href: "/api", title: "API index" },
      { href: "/playground", title: "Playground" },
    ],
  },
];

/**
 * The Agents section: the `elicitjs/agent` SDK, co-authoring protocol and the
 * `elicitjs-mcp` server pages, under `/agents`. The navbar's Agents link opens
 * them, and the sidebar lists them in place of the main library docs groups.
 */
export const AGENTS: NavGroup[] = [
  {
    group: "Agents",
    pages: [
      { href: "/agents", title: "Overview" },
      { href: "/agents/sdk", title: "Agent SDK (elicitjs/agent)" },
      { href: "/agents/sdk/validation", title: "Validation and repair" },
      { href: "/agents/sdk/readback", title: "Reading answers" },
    ],
  },
  {
    group: "Chart integrations",
    pages: [
      { href: "/agents/co-authoring", title: "Co-authoring & exchange" },
      { href: "/agents/co-authoring/actions", title: "Host actions" },
      { href: "/agents/co-authoring/json-render", title: "json-render" },
      { href: "/agents/co-authoring/a2ui", title: "A2UI" },
      { href: "/agents/co-authoring/openui", title: "OpenUI" },
      { href: "/agents/co-authoring/ag-ui", title: "AG-UI & AI SDK" },
    ],
  },
  {
    group: "MCP server",
    pages: [
      { href: "/agents/mcp", title: "Overview" },
      { href: "/agents/mcp/setup", title: "Setup" },
      { href: "/agents/mcp/examples", title: "Example chats" },
      { href: "/agents/mcp/configuration", title: "Configuration and troubleshooting" },
      { href: "/agents/mcp/chat", title: "Asking in a chat" },
      { href: "/agents/mcp/updates", title: "Update a card" },
      { href: "/agents/mcp/build", title: "Building with an agent" },
      { href: "/agents/mcp/export", title: "Render and export" },
    ],
  },
  {
    group: "MCP reference",
    pages: [
      { href: "/agents/mcp/tools", title: "Chat tools and prompts" },
      { href: "/agents/mcp/build-tools", title: "Build tools" },
    ],
  },
];

/** True for a route in the Agents section. */
export const isAgentsRoute = (route: string) => route === "/agents" || route.startsWith("/agents/");
