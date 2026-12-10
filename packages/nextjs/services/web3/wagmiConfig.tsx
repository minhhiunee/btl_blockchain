import { wagmiConnectors } from "./wagmiConnectors";
import { Chain, createClient, http } from "viem";
import { hardhat, mainnet } from "viem/chains";
import { createConfig } from "wagmi";
import scaffoldConfig from "~~/scaffold.config";
import { getAlchemyHttpUrl } from "~~/utils/scaffold-eth";

const { targetNetworks } = scaffoldConfig;

// Only include mainnet when not running solely on local hardhat, or keep mainnet for ENS when targeting testnets/mainnets
export const enabledChains = targetNetworks.find((network: Chain) => network.id === 1)
  ? targetNetworks
  : ([...targetNetworks, mainnet] as const);

export const wagmiConfig = createConfig({
  chains: enabledChains,
  connectors: wagmiConnectors,
  ssr: true,
  client({ chain }) {
    const isHardhat = chain.id === (hardhat as Chain).id;
    return createClient({
      chain,
      transport: isHardhat
        ? http("http://127.0.0.1:8545", {
            batch: {
              batchSize: 100,
              wait: 16,
            },
          })
        : http(getAlchemyHttpUrl(chain.id)),
      batch: {
        multicall: true,
      },
      ...(isHardhat
        ? { pollingInterval: 15000 }
        : {
            pollingInterval: scaffoldConfig.pollingInterval,
          }),
    });
  },
});
