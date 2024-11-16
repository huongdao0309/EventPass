EventPass Ticketing dApp

Full-stack decentralized event ticketing application built with Solidity / Hardhat (contracts-mocha) and React / Vite / TypeScript / viem (frontend).

Attendees can mint event passes on Hardhat localhost (chainId: 31337), authorized scanner accounts (SCANNER_ROLE) can verify and check in passes with duplicate-scan protection (AlreadyCheckedIn()), and the admin wallet can withdraw collected revenue.

Project Structure

eventpass-dapp/
├── contracts-mocha/          # Hardhat project, Solidity contracts, scripts, tests
│   ├── contracts/            # EventPass smart contract
│   ├── scripts/
│   │   ├── deploy.ts         # Contract deployment script
│   │   └── grant-scanner.ts  # Grants SCANNER_ROLE to a scanner wallet
│   └── test/                 # Contract test suite
├── frontend/                 # React + Vite + TypeScript + viem web app
│   └── src/
│       ├── App.tsx           # Mint, Lookup, Check-In, and Withdraw UI
│       └── config.json       # Contract address, chainId (31337), and ABI
├── .gitignore
└── README.md


Features

Pass Minting: Connect MetaMask on chain 31337 and mint passes at the configured price (0.05 ETH in the demo setup).

Pass Lookup: Reads ownerOf(tokenId) and checkedIn(tokenId) directly from the contract.

Role-Based Check-In: Only wallets with SCANNER_ROLE can call checkIn(tokenId). Unauthorized calls revert with AccessControlUnauthorizedAccount, and duplicate check-ins revert with AlreadyCheckedIn().

Admin Payout: Admin wallet calls withdrawRevenue() to transfer collected funds to the payout wallet and reset the contract balance to 0 ETH.

Gas Cap Workaround: writePass in frontend/src/App.tsx passes an explicit gas: 300_000n cap on checkIn calls to avoid the 21000000 gas-cap error on Hardhat localhost.

Prerequisites

Node.js (v18+ recommended) and npm

MetaMask browser extension configured for Hardhat Localhost:

RPC URL: http://127.0.0.1:8545

Chain ID: 31337

Currency Symbol: ETH

Local Setup & Run

1. Start the Hardhat Node

Set-Location E:\HCL\HuongDao\eventpass-dapp\contracts-mocha
npx hardhat node


Keep this terminal running. Import the Hardhat test accounts you need (Admin and Scanner) into MetaMask using the private keys printed in the terminal.

2. Deploy the Contract

In a new terminal:

Set-Location E:\HCL\HuongDao\eventpass-dapp\contracts-mocha
npx hardhat run scripts/deploy.ts --network localhost


Verify that frontend/src/config.json contains the deployed contract address (default first deploy on Hardhat is 0x5fbdb2315678afecb367f032d93f642f64180aa3) and matching ABI.

3. Grant SCANNER_ROLE

Grant the scanner role to the MetaMask account used for check-in:

Set-Location E:\HCL\HuongDao\eventpass-dapp\contracts-mocha
$env:SCANNER_ADDRESS = "0x90F79bf6EB2c4f870365E785982E1f101E93b906"
npx hardhat run scripts/grant-scanner.ts --network localhost


Expected output: hasRole: true.

4. Start the Frontend

Set-Location E:\HCL\HuongDao\eventpass-dapp\frontend
npm install
npm run dev


Open http://localhost:5173/ in your browser.

End-to-End Usage Flow

Mint Pass: Connect an attendee wallet on chain 31337 and click Mint Pass (0.05 ETH).

Lookup & Check In: Switch MetaMask to the account holding SCANNER_ROLE, enter the token ID, click Lookup (Checked In: No), then click Check In Pass.

Verify Duplicate Guard: Click Lookup (Checked In: Yes), then click Check In Pass again to confirm it reverts with AlreadyCheckedIn().

Withdraw Revenue: Switch MetaMask to the admin wallet (0xf39f...2266), click Withdraw Revenue to Payout Wallet, and confirm Contract Balance drops to 0 ETH.

Troubleshooting

AccessControlUnauthorizedAccount on checkIn: The active MetaMask account does not hold SCANNER_ROLE. Run scripts/grant-scanner.ts with that exact address.

High gas limit (21000000) on checkIn: Confirm writePass in frontend/src/App.tsx includes ...(functionName === "checkIn" ? { gas: 300_000n } : {}).

Stale nonce after restarting hardhat node: In MetaMask, go to Settings → Advanced → Clear activity tab data for the local network.

Git Setup & Pushing to huongdao0309

If you have not initialized Git yet or need to push to the huongdao0309 account instead of TTT9954:

Set-Location E:\HCL\HuongDao\eventpass-dapp
git init -b main
git remote add origin https://github.com/huongdao0309/<REPO_NAME>.git
git add .
git commit -m "Initial commit: EventPass dApp"
git push -u origin main


If Windows still authenticates with TTT9954, open Windows Credential Manager → Windows Credentials, remove the saved git:https://github.com entry, and run git push -u origin main again to sign in as huongdao0309