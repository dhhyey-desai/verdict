import type { Metadata } from "next";
import { Archivo, Source_Serif_4 } from "next/font/google";
import "./globals.css";

// One sans family carries the whole interface. Its width axis does the work
// a second typeface usually would: wide for the wordmark, narrow for chart
// labels, normal for reading.
const archivo = Archivo({
  subsets: ["latin"],
  axes: ["wdth"],
  variable: "--font-archivo",
  display: "swap",
});

// Businesses are treated as species, and species names are set in italic
// serif, as they are in any natural history plate.
const serif = Source_Serif_4({
  subsets: ["latin"],
  style: ["italic", "normal"],
  variable: "--font-serif",
  display: "swap",
});

export const metadata: Metadata = {
  title: "Verdict",
  description: "One sentence in. A running business out. Test a business idea on 21,800 simulated customers, then build it.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className={`${archivo.variable} ${serif.variable}`}>
      <body>{children}</body>
    </html>
  );
}
