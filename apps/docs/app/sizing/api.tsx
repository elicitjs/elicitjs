import type { ApiEntry } from '../../lib/types';

export const api: ApiEntry[] = [
  {
    name: "Elicit({ responsive, width, height, … })",
    summary: (
      <>
        The <code className="inline">responsive</code> option on the <code className="inline">ElicitSpec</code> sets how the chart fits its parent element. Marks, edits and scales read the chart&rsquo;s inner size after any resize, so the whole chart lays out again at the new size.
      </>
    ),
    options: [
      {
        name: "responsive",
        type: "'fixed' | 'scale' | 'reflow' | true",
        default: "'fixed'",
        desc: (
          <>
            <code className="inline">'fixed'</code> draws at <code className="inline">width</code> and <code className="inline">height</code> in pixels. <code className="inline">'scale'</code> draws the chart once in a viewBox, which the browser stretches to the parent&rsquo;s width while keeping the aspect ratio. <code className="inline">'reflow'</code>, or <code className="inline">true</code>, redraws the chart at the parent&rsquo;s measured width each time the parent resizes.
          </>
        ),
      },
      {
        name: "width / height",
        type: "number",
        default: "600 / 400",
        desc: (
          <>
            The design size: the exact pixels in <code className="inline">"fixed"</code>, the viewBox in <code className="inline">"scale"</code>, and the starting width and the fixed height in <code className="inline">"reflow"</code>.
          </>
        ),
      },
    ],
    returns: (
      <>
        The same <b>Chart</b>. A <code className="inline">"reflow"</code> chart also watches its parent with a <code className="inline">ResizeObserver</code>. In every mode, <code className="inline">chart.destroy()</code> stops the chart&rsquo;s observers, detaches the chart from its dataset and releases its renderer. Call <code className="inline">chart.destroy()</code> when you unmount the chart.
      </>
    ),
  },
];
