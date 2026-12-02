import Link from "next/link";

export default function Home() {
  return (
    <>
      <h1>Group Maker</h1>
      <p className="muted">Sort a room into small, balanced groups. Participants scan a QR code and answer a few questions.</p>
      <p>
        <Link href="/host">Host a session →</Link>
      </p>
    </>
  );
}
