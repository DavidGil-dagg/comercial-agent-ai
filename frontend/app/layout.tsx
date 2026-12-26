import type { Metadata, Viewport } from "next";
import { Sofia_Sans, Sofia_Sans_Extra_Condensed } from "next/font/google";
import { CopilotKit } from "@copilotkit/react-core/v2";
import "@copilotkit/react-core/v2/styles.css";
import "./globals.css";

const text = Sofia_Sans({ subsets: ["latin"], variable: "--font-text" });
const display = Sofia_Sans_Extra_Condensed({
  subsets: ["latin"],
  variable: "--font-display",
});

export const metadata: Metadata = {
  title: "ComercialAgent",
  description: "Consulta el catálogo y pide tu cotización, por voz o por chat.",
};

export const viewport: Viewport = {
  themeColor: "#8fbcf2",
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="es" className={`${text.variable} ${display.variable}`}>
      <body>
        {/* Sin inspector ni avisos técnicos de CopilotKit: tapaban los paneles y el
            cuadro de texto. Los errores se explican en la propia página. */}
        <CopilotKit
          runtimeUrl="/api/copilotkit"
          agent="comercial_agent"
          useSingleEndpoint
          enableInspector={false}
          showDevConsole={false}
        >
          {children}
        </CopilotKit>
      </body>
    </html>
  );
}
