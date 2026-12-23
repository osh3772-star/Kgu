import { Sentences } from "@/components/site/readable-text";
import { DocFrame } from "@/components/site/site-frame";
import { LEGAL_EFFECTIVE_DATE, type LegalDoc } from "@/content/legal";

/** 개인정보처리방침·이용약관 한 장. 문구는 content/legal.ts에만 둔다. */
export function LegalView({ doc }: { readonly doc: LegalDoc }) {
  return (
    <DocFrame id={doc.key} title={doc.title} lead={doc.lead}>
      <article className="card legal" aria-labelledby={`screen-title-${doc.key}`}>
        <p className="meta">시행일: {LEGAL_EFFECTIVE_DATE}</p>
        {doc.sections.map((section) => (
          <section key={section.heading}>
            <h2>{section.heading}</h2>
            <Sentences text={section.body} />
          </section>
        ))}
      </article>
    </DocFrame>
  );
}
