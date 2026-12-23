import { AppProvider, useApp } from './store/AppContext';
import { AppShell } from './components/layout/AppShell';
import { ToastContainer } from './components/ui/ToastContainer';
import { ReceiptModal } from './components/receipt/ReceiptModal';
import { AuthScreen } from './modules/AuthScreen';
import { HomeModule } from './modules/HomeModule';
import { PosTerminalModule } from './modules/PosTerminalModule';
import { DeliveriesModule } from './modules/DeliveriesModule';
import { ProducersModule } from './modules/ProducersModule';
import { ProducerProfileModule } from './modules/ProducerProfileModule';
import { DailyPricesModule } from './modules/DailyPricesModule';
import { PaymentsModule } from './modules/PaymentsModule';
import { DisputesModule } from './modules/DisputesModule';
import { RuleEngineModule } from './modules/RuleEngineModule';

function ActiveModuleRouter() {
  const { activeTab, currentRole } = useApp();

  if (currentRole !== 'YONETICI' && (activeTab === 'prices' || activeTab === 'rules')) {
    return <HomeModule />;
  }
  if (currentRole === 'ALICI' && activeTab === 'profile') {
    return <HomeModule />;
  }

  switch (activeTab) {
    case 'home':
      return <HomeModule />;
    case 'pos':
      return <PosTerminalModule />;
    case 'deliveries':
      return <DeliveriesModule />;
    case 'producers':
      return <ProducersModule />;
    case 'profile':
      return <ProducerProfileModule />;
    case 'prices':
      return <DailyPricesModule />;
    case 'payments':
      return <PaymentsModule />;
    case 'disputes':
      return <DisputesModule />;
    case 'rules':
      return <RuleEngineModule />;
    default:
      return <HomeModule />;
  }
}

function AuthenticatedApp() {
  const { currentUser } = useApp();

  if (!currentUser) {
    return <AuthScreen />;
  }

  return (
    <>
      <AppShell>
        <ActiveModuleRouter />
      </AppShell>
      <ReceiptModal />
    </>
  );
}

export function App() {
  return (
    <AppProvider>
      <AuthenticatedApp />
      <ToastContainer />
    </AppProvider>
  );
}

export default App;
