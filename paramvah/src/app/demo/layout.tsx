import { Shell } from "@/components/Shell";
import { StoreProvider } from "@/components/StoreProvider";
import { ToastProvider } from "@/components/ui/toast";

export default function Layout({ children }: LayoutProps<"/demo">) {
  return (
    <ToastProvider>
      <StoreProvider mode="demo">
        <Shell>{children}</Shell>
      </StoreProvider>
    </ToastProvider>
  );
}
