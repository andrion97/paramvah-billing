import { Shell } from "@/components/Shell";
import { StoreProvider } from "@/components/StoreProvider";
import { ToastProvider } from "@/components/ui/toast";

export default function Layout({ children }: LayoutProps<"/app">) {
  return (
    <ToastProvider>
      <StoreProvider mode="live">
        <Shell>{children}</Shell>
      </StoreProvider>
    </ToastProvider>
  );
}
