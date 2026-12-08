export default function AuthLayout({ children }: LayoutProps<"/">) {
  return (
    <main className="mx-auto flex w-full max-w-md flex-1 flex-col justify-center px-4 py-12">
      <h1 className="mb-6 text-center text-2xl font-bold">CRM Opensource</h1>
      <div className="animate-enter rounded-3xl border border-line bg-surface p-7 shadow-lift">
        {children}
      </div>
    </main>
  );
}
