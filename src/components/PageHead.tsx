import type { ReactNode } from "react";

/**
 * The navy band at the top of every screen, one piece with the top bar: where you are (`eyebrow`), the title, `side`
 * (a number or one button beside it) and whatever belongs under it. It runs edge to edge, whatever holds it.
 */
export default function PageHead({ eyebrow, title, side, children }: {
  eyebrow?: ReactNode; title: ReactNode; side?: ReactNode; children?: ReactNode;
}) {
  return (
    <div className="hero">
      <div className="hero-top">
        <div className="hero-text">
          {eyebrow && <div className="eyebrow">{eyebrow}</div>}
          <h1>{title}</h1>
        </div>
        {side}
      </div>
      {children}
    </div>
  );
}
