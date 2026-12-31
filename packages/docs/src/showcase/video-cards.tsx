import { Link } from "react-router";
import type { ShowcaseVideo } from "./videos";

/** Links to videos, as equal squares. Each picture keeps its own shape inside its square. */
export function VideoCards({ videos }: { videos: ShowcaseVideo[] }) {
  return (
    <ul className="showcase-cards">
      {videos.map(({ slug, title, short, templates, size }) => {
        const { width, height } = size({});
        return (
          <li key={slug}>
            <Link to={`/demos/${slug}`}>
              <span className="showcase-cards__square">
                <img src={templates[0]?.image} alt="" width={width} height={height} />
              </span>
              <strong>{title}</strong>
            </Link>
            <p>{short}</p>
          </li>
        );
      })}
    </ul>
  );
}
