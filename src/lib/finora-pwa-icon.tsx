export function FinoraPwaIcon({ size }: { size: number }) {
  return (
    <div style={{
      width: size,
      height: size,
      display: "flex",
      alignItems: "center",
      justifyContent: "center",
      backgroundColor: "#090d12",
      borderRadius: size * 0.23,
    }}>
      <div style={{
        width: size * 0.72,
        height: size * 0.72,
        display: "flex",
        flexDirection: "column",
        alignItems: "center",
        justifyContent: "center",
        backgroundColor: "#101c19",
        border: `${Math.max(2, size * 0.012)}px solid #24463b`,
        borderRadius: size * 0.19,
      }}>
        <div style={{
          color: "#31d6a0",
          fontSize: size * 0.48,
          fontWeight: 800,
          lineHeight: 1,
          letterSpacing: -size * 0.035,
        }}>F</div>
        <div style={{
          width: size * 0.34,
          height: size * 0.055,
          display: "flex",
          backgroundColor: "#31d6a0",
          borderRadius: size * 0.04,
          marginTop: size * 0.04,
        }} />
      </div>
    </div>
  );
}
