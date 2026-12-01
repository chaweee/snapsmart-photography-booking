import { useEffect, useState } from "react";

type Photo = { id: string; title: string; image_url: string };

export default function PortfolioSlideshow({ photos }: { photos: Photo[] }) {
  const [index, setIndex] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [paused, setPaused] = useState(false);
  const slides = photos;
  const current = slides[index % slides.length];

  useEffect(() => {
    const preference = window.matchMedia("(prefers-reduced-motion: reduce)");
    if (!preference.matches) {
      const start = window.setTimeout(() => setPlaying(true), 0);
      return () => window.clearTimeout(start);
    }
  }, []);

  useEffect(() => {
    if (!playing || paused || slides.length < 2) return;
    const timer = window.setInterval(() => setIndex((value) => (value + 1) % slides.length), 1600);
    return () => window.clearInterval(timer);
  }, [playing, paused, slides.length]);

  if (!current) return null;

  return (
    <section className="portfolio-slideshow" aria-label="Portfolio highlights. Focus to pause." aria-roledescription="carousel" tabIndex={0} onFocus={() => setPaused(true)} onBlur={() => setPaused(false)}>
      {slides.map((photo, slideIndex) => {
        const position = (slideIndex - index + slides.length) % slides.length;
        const state = position === 0 ? "current" : position === 1 ? "next" : position === slides.length - 1 ? "previous" : position > slides.length / 2 ? "hidden-left" : "hidden-right";
        return <div className={`portfolio-slideshow-image is-${state}`} key={photo.id} aria-hidden={state !== "current"}>
          <img src={photo.image_url} alt={state === "current" ? photo.title || "Portfolio highlight" : ""} loading={state.startsWith("hidden") ? "lazy" : "eager"} />
        </div>;
      })}
    </section>
  );
}
