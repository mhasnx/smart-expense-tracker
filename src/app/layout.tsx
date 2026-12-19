import type { Metadata, Viewport } from "next";
import { Geist, Geist_Mono, Hind_Siliguri } from "next/font/google";
import "./globals.css";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

const bangla = Hind_Siliguri({
  variable: "--font-bangla",
  subsets: ["bengali", "latin"],
  weight: ["400", "500", "600", "700"],
});

export const metadata: Metadata = {
  metadataBase: new URL("https://smart-expense-tracker-hazel-six.vercel.app"),
  title: "Amar Hisab",
  description: "Amar Hisab — আয়-ব্যয়ের সহজ, নিরাপদ হিসাব। Smart personal finance tracker for Bangladesh.",
  applicationName: "Amar Hisab",
  icons: { icon: "/logo.png", apple: "/logo.png" },
  openGraph: { title: "Amar Hisab", description: "Amar Hisab — আয়-ব্যয়ের সহজ, নিরাপদ হিসাব।", images: ["/logo.png"] },
  robots: { index: false, follow: false },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#f4f7f6" },
    { media: "(prefers-color-scheme: dark)", color: "#070b14" },
  ],
};

// Applies the saved theme before first paint (no flash). Static string, no user input.
const themeScript = `try{var t=localStorage.getItem('ah-theme');if(t==='dark'||(!t&&matchMedia('(prefers-color-scheme: dark)').matches))document.documentElement.classList.add('dark')}catch(e){}`;

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="bn"
      suppressHydrationWarning
      className={`${geistSans.variable} ${geistMono.variable} ${bangla.variable} h-full antialiased`}
    >
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeScript }} />
      </head>
      <body className="min-h-full flex flex-col bg-surface text-ink">{children}</body>
    </html>
  );
}
