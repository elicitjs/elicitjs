/**
 * The docs' examples as JSON specs (docs-examples.generated.json, made by
 * scripts/gen-playground-examples.mjs), loaded the first time they are searched.
 */
export type DocsExample = {
  /** The example file under app/, without `.example.txt`. */
  id: string;
  /** The docs page that shows it. */
  route: string;
  page: string;
  title: string;
  blurb: string;
  try: string;
  /** Every keyword `type` and top-level key it uses. */
  keywords: string[];
  json: Record<string, unknown>;
};

let loading: Promise<DocsExample[]> | null = null;

export function loadDocsExamples(): Promise<DocsExample[]> {
  loading ??= import('./docs-examples.generated.json').then((m) => (m.default as unknown as DocsExample[]) ?? []);
  return loading;
}
