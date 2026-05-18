import { Link, useLocation } from "react-router-dom";
import { motion } from "framer-motion";
import { Compass, Home } from "lucide-react";

/**
 * Friendly catch-all for unknown URLs. Replaces a silent redirect with
 * an explicit "this page doesn't exist" so the user understands what
 * happened — useful for typos, expired share links, or routes that
 * existed in an older build.
 */
export default function NotFoundPage() {
  const location = useLocation();

  return (
    <motion.div
      initial={{ opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.25 }}
      style={{
        minHeight: "100%",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        padding: "48px 24px",
        textAlign: "center",
      }}
    >
      <div style={{ maxWidth: 460 }}>
        <div
          style={{
            width: 72,
            height: 72,
            borderRadius: "50%",
            background: "rgba(99, 102, 241, 0.12)",
            color: "var(--color-primary, #6366f1)",
            display: "inline-flex",
            alignItems: "center",
            justifyContent: "center",
            marginBottom: 20,
          }}
        >
          <Compass size={32} />
        </div>

        <h1 style={{ fontSize: 32, fontWeight: 700, marginBottom: 8 }}>
          Page not found
        </h1>

        <p
          style={{
            color: "var(--color-text-muted, #94a3b8)",
            marginBottom: 24,
            lineHeight: 1.5,
          }}
        >
          We couldn't find anything at{" "}
          <code
            style={{
              padding: "2px 6px",
              borderRadius: 4,
              background: "rgba(255,255,255,0.06)",
            }}
          >
            {location.pathname}
          </code>
          . The link may be broken, or the page may have moved.
        </p>

        <Link
          to="/dashboard"
          style={{
            display: "inline-flex",
            alignItems: "center",
            gap: 8,
            padding: "10px 18px",
            borderRadius: 10,
            background: "var(--color-primary, #6366f1)",
            color: "white",
            textDecoration: "none",
            fontWeight: 600,
          }}
        >
          <Home size={16} />
          Back to dashboard
        </Link>
      </div>
    </motion.div>
  );
}
