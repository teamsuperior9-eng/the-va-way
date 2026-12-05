// Structured data for search engines, as Next's JSON-LD guide recommends: a plain script tag with "<" escaped so
// no string in the data can close the tag early. Build the data with the helpers in content/seo.ts.

export default function JsonLd({ data }: { data: object | object[] }) {
  return (
    <script
      type="application/ld+json"
      dangerouslySetInnerHTML={{ __html: JSON.stringify(data).replace(/</g, "\\u003c") }}
    />
  );
}
