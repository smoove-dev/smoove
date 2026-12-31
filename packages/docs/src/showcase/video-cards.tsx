import type { CSSProperties } from "react";
import { Link } from "react-router";
import type { ShowcaseVideo } from "./videos";

/** Links to videos. The pictures of one row have the same height, whatever their shape. */
export function VideoCards({ videos }: { videos: ShowcaseVideo[] }) {
  return (
    <ul className="showcase-cards">
      {videos.map(({ slug, title, summary, templates, size }) => {
        const { width, height } = size({});
        return (
          <li key={slug} style={{ "--ratio": width / height } as CSSProperties}>
            <Link to={`/showcase/${slug}`}>
              <img src={templates[0]?.image} alt="" width={width} height={height} />
              <strong>{title}</strong>
            </Link>
            <p>{summary}</p>
          </li>
        );
      })}
    </ul>
  );
}
