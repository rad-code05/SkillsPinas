import { notFound } from "next/navigation";

// Unknown paths inside a language (e.g. /tl/abc) show the translated 404 page.
export default function CatchAllPage() {
  notFound();
}
