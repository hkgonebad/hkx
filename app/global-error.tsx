"use client";

// Global error boundary — rendered outside of layout providers,
// so must not use ThemeProvider, SidebarContext, or any context-dependent components.
export default function GlobalError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <html lang="en">
      <body
        style={{
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          justifyContent: "center",
          minHeight: "100vh",
          fontFamily: "sans-serif",
          gap: "1rem",
          padding: "2rem",
          textAlign: "center",
        }}
      >
        <h1 style={{ fontSize: "1.5rem", fontWeight: 600 }}>
          Something went wrong
        </h1>
        <p style={{ color: "#666", maxWidth: 400 }}>
          An unexpected error occurred. Please try refreshing the page.
          {error.digest && (
            <span
              style={{ display: "block", fontSize: "0.75rem", marginTop: 8 }}
            >
              Error ID: {error.digest}
            </span>
          )}
        </p>
        <button
          type="button"
          onClick={reset}
          style={{
            padding: "0.5rem 1.5rem",
            borderRadius: 6,
            border: "1px solid #ccc",
            cursor: "pointer",
            fontSize: "0.875rem",
          }}
        >
          Try again
        </button>
      </body>
    </html>
  );
}
