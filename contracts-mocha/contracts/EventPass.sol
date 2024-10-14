// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import "@openzeppelin/contracts/token/ERC721/ERC721.sol";
import "@openzeppelin/contracts/access/AccessControl.sol";
import "@openzeppelin/contracts/utils/ReentrancyGuard.sol";

contract EventPass is ERC721, AccessControl, ReentrancyGuard {
    bytes32 public constant SCANNER_ROLE = keccak256("SCANNER_ROLE");

    uint256 public immutable maxSupply;
    uint256 public immutable maxPerWallet;
    uint256 public ticketPriceWei;
    uint256 public nextTokenId = 1;
    uint256 public totalMinted;
    uint256 public totalRevenue;
    bool public salesActive;

    address public payoutWallet;

    mapping(uint256 => bool) public checkedIn;
    mapping(address => uint256) public mintedByWallet;

    error SalesClosed();
    error SoldOut();
    error WalletLimitReached();
    error IncorrectPayment();
    error InvalidToken();
    error AlreadyCheckedIn();
    error ZeroAddress();
    error TransferFailed();

    event TicketMinted(address indexed buyer, uint256 indexed tokenId, uint256 pricePaid);
    event TicketCheckedIn(uint256 indexed tokenId, address indexed scanner, uint256 timestamp);
    event SalesStatusChanged(bool active);
    event TicketPriceUpdated(uint256 newPriceWei);
    event PayoutWithdrawn(address indexed to, uint256 amount);

    constructor(
        string memory name_,
        string memory symbol_,
        uint256 maxSupply_,
        uint256 maxPerWallet_,
        uint256 ticketPriceWei_,
        address admin_,
        address payoutWallet_
    ) ERC721(name_, symbol_) {
        if (admin_ == address(0) || payoutWallet_ == address(0)) revert ZeroAddress();
        require(maxSupply_ > 0 && maxPerWallet_ > 0, "Invalid limits");

        maxSupply = maxSupply_;
        maxPerWallet = maxPerWallet_;
        ticketPriceWei = ticketPriceWei_;
        payoutWallet = payoutWallet_;
        salesActive = true;

        _grantRole(DEFAULT_ADMIN_ROLE, admin_);
        _grantRole(SCANNER_ROLE, admin_);
    }

    function mintTicket() external payable nonReentrant returns (uint256 tokenId) {
        if (!salesActive) revert SalesClosed();
        if (totalMinted >= maxSupply) revert SoldOut();
        if (mintedByWallet[msg.sender] >= maxPerWallet) revert WalletLimitReached();
        if (msg.value != ticketPriceWei) revert IncorrectPayment();

        tokenId = nextTokenId++;
        totalMinted += 1;
        totalRevenue += msg.value;
        mintedByWallet[msg.sender] += 1;

        _safeMint(msg.sender, tokenId);
        emit TicketMinted(msg.sender, tokenId, msg.value);
    }

    function checkIn(uint256 tokenId) external onlyRole(SCANNER_ROLE) {
        if (_ownerOf(tokenId) == address(0)) revert InvalidToken();
        if (checkedIn[tokenId]) revert AlreadyCheckedIn();

        checkedIn[tokenId] = true;
        emit TicketCheckedIn(tokenId, msg.sender, block.timestamp);
    }

    function setSalesActive(bool active) external onlyRole(DEFAULT_ADMIN_ROLE) {
        salesActive = active;
        emit SalesStatusChanged(active);
    }

    function setTicketPrice(uint256 newPriceWei) external onlyRole(DEFAULT_ADMIN_ROLE) {
        ticketPriceWei = newPriceWei;
        emit TicketPriceUpdated(newPriceWei);
    }

    function setPayoutWallet(address newPayoutWallet) external onlyRole(DEFAULT_ADMIN_ROLE) {
        if (newPayoutWallet == address(0)) revert ZeroAddress();
        payoutWallet = newPayoutWallet;
    }

    function withdrawRevenue() external onlyRole(DEFAULT_ADMIN_ROLE) nonReentrant {
        uint256 balance = address(this).balance;
        if (balance == 0) revert TransferFailed();

        (bool ok, ) = payoutWallet.call{value: balance}("");
        if (!ok) revert TransferFailed();

        emit PayoutWithdrawn(payoutWallet, balance);
    }

    function supportsInterface(bytes4 interfaceId)
        public
        view
        override(ERC721, AccessControl)
        returns (bool)
    {
        return super.supportsInterface(interfaceId);
    }
}