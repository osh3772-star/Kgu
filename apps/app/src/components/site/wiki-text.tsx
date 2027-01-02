import { Fragment, useMemo } from "react";

import { ExternalLink } from "@/components/site/nav-link";
import { readWikiText, type WikiSpan } from "@/lib/wiki-text";

function Spans({ spans }: { readonly spans: readonly WikiSpan[] }) {
  return spans.map((span, index) => (
    <Fragment key={index}>
      {span.kind === "bold" ? (
        <b>{span.text}</b>
      ) : span.kind === "code" ? (
        <code>{span.text}</code>
      ) : span.kind === "link" ? (
        <ExternalLink href={span.href}>{span.text}</ExternalLink>
      ) : (
        span.text
      )}
    </Fragment>
  ));
}

/** 위키 조각 하나의 글 */
export function WikiText({ text }: { readonly text: string }) {
  const nodes = useMemo(() => readWikiText(text), [text]);
  return (
    <div className="wiki-text">
      {nodes.map((node, index) => {
        if (node.kind === "text") return <p key={index}><Spans spans={node.spans} /></p>;
        if (node.kind === "list") {
          const items = node.items.map((item, at) => <li key={at}><Spans spans={item} /></li>);
          return node.ordered ? <ol key={index}>{items}</ol> : <ul key={index}>{items}</ul>;
        }
        return (
          <div key={index} className="wiki-table">
            <table>
              <thead>
                <tr>{node.head.map((cell, at) => <th key={at} scope="col"><Spans spans={cell} /></th>)}</tr>
              </thead>
              <tbody>
                {node.rows.map((row, at) => <tr key={at}>{row.map((cell, column) => <td key={column}><Spans spans={cell} /></td>)}</tr>)}
              </tbody>
            </table>
          </div>
        );
      })}
    </div>
  );
}
