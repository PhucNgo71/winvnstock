import "./globals.css";
import "./portfolio.css";

export const metadata = {
  title: "WinVNstock · Dòng tiền và danh mục",
  description: "Xem dòng tiền theo tháng và so sánh cổ phiếu Việt Nam với VN-Index.",
  robots: { index: false, follow: false },
};

export default function RootLayout({ children }) {
  return (
    <html lang="vi">
      <body>
        {children}
      </body>
    </html>
  );
}
