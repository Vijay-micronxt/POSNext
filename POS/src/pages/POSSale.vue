<template>
	<div
		class="flex flex-col bg-gray-50 overflow-x-hidden"
		style="height: 100vh; max-height: 100vh"
	>
		<!-- Loading State -->
		<LoadingSpinner v-if="uiStore.isLoading" />

		<!-- Main App -->
		<template v-else>
			<!-- Header -->
			<POSHeader
				:current-time="shiftStore.currentTime"
				:shift-duration="shiftStore.shiftDuration"
				:has-open-shift="shiftStore.hasOpenShift"
				:profile-name="shiftStore.profileName"
				:user-name="userName"
				:user-image="userImage"
				:is-offline="offlineStore.isOffline"
				:is-syncing="offlineStore.isSyncing"
				:pending-invoices-count="offlineStore.pendingInvoicesCount"
				:is-any-dialog-open="uiStore.isAnyDialogOpen"
				:cache-syncing="itemStore.cacheSyncing"
				:cache-stats="itemStore.cacheStats"
				:stock-sync-active="isStockSyncActive"
				:is-refreshing="stockStore.refreshing"
				:silent-print-enabled="posSettingsStore.silentPrint"
				:qz-connected="qzConnected"
				@sync-click="handleSyncClick"
				@printer-click="openHistoryDialog"
				@refresh-click="handleRefresh"
				@clear-cache="handleClearCache"
				@logout="uiStore.showLogoutDialog = true"
			>
				<template #menu-items>
					<button
						v-if="shiftStore.hasOpenShift"
						@click="uiStore.showOpenShiftDialog = true"
						class="w-full text-start px-4 py-2.5 text-sm text-gray-700 hover:bg-blue-50 flex items-center gap-3 transition-colors"
					>
						<svg
							class="w-5 h-5 text-blue-600"
							fill="none"
							stroke="currentColor"
							viewBox="0 0 24 24"
						>
							<path
								stroke-linecap="round"
								stroke-linejoin="round"
								stroke-width="2"
								d="M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z"
							/>
						</svg>
						<span>{{ __("View Shift") }}</span>
					</button>
					<button
						v-if="canAccessShiftActions"
						@click="openDraftDialog"
						class="w-full text-start px-4 py-2.5 text-sm text-gray-700 hover:bg-purple-50 flex items-center gap-3 transition-colors relative"
					>
						<svg
							class="w-5 h-5 text-purple-600"
							fill="none"
							stroke="currentColor"
							viewBox="0 0 24 24"
						>
							<path
								stroke-linecap="round"
								stroke-linejoin="round"
								stroke-width="2"
								d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z"
							/>
						</svg>
						<span>{{ __("Draft Invoices") }}</span>
						<span
							v-if="draftsStore.draftsCount > 0"
							class="ms-auto text-xs bg-purple-600 text-white px-1.5 py-0.5 rounded-full"
						>
							{{ draftsStore.draftsCount }}
						</span>
					</button>
					<button
						v-if="canAccessShiftActions"
						@click="openHistoryDialog"
						class="w-full text-start px-4 py-2.5 text-sm text-gray-700 hover:bg-indigo-50 flex items-center gap-3 transition-colors"
					>
						<svg
							class="w-5 h-5 text-indigo-600"
							fill="none"
							stroke="currentColor"
							viewBox="0 0 24 24"
						>
							<path
								stroke-linecap="round"
								stroke-linejoin="round"
								stroke-width="2"
								d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z"
							/>
						</svg>
						<span>{{ __("Invoice History") }}</span>
					</button>
					<button
						v-if="offlineStore.pendingInvoicesCount > 0"
						@click="
							uiStore.showOfflineInvoicesDialog = true;
							offlineStore.loadPendingInvoices();
						"
						class="w-full text-start px-4 py-2.5 text-sm text-gray-700 hover:bg-orange-50 flex items-center gap-3 transition-colors relative"
					>
						<svg
							class="w-5 h-5 text-orange-600"
							fill="none"
							stroke="currentColor"
							viewBox="0 0 24 24"
						>
							<path
								stroke-linecap="round"
								stroke-linejoin="round"
								stroke-width="2"
								d="M12 8v4m0 4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z"
							/>
						</svg>
						<span>{{ __("Offline Invoices") }}</span>
						<span
							class="ms-auto text-xs bg-orange-600 text-white px-1.5 py-0.5 rounded-full"
						>
							{{ offlineStore.pendingInvoicesCount }}
						</span>
					</button>
					<button
						v-if="canAccessShiftActions"
						@click="openReturnDialog"
						class="w-full text-start px-4 py-2.5 text-sm text-gray-700 hover:bg-red-50 flex items-center gap-3 transition-colors"
					>
						<svg
							class="w-5 h-5 text-red-600"
							fill="none"
							stroke="currentColor"
							viewBox="0 0 24 24"
						>
							<path
								stroke-linecap="round"
								stroke-linejoin="round"
								stroke-width="2"
								d="M3 10h10a8 8 0 018 8v2M3 10l6 6m-6-6l6-6"
							/>
						</svg>
						<span>{{ __("Return Invoice") }}</span>
					</button>
					<button
						v-if="canAccessShiftActions && canSwitchToDesk"
						@click="switchToDesk"
						class="w-full text-start px-4 py-2.5 text-sm text-gray-700 hover:bg-emerald-50 flex items-center gap-3 transition-colors"
					>
						<svg
							class="w-5 h-5 text-emerald-600"
							fill="none"
							stroke="currentColor"
							viewBox="0 0 24 24"
						>
							<path
								stroke-linecap="round"
								stroke-linejoin="round"
								stroke-width="2"
								d="M3 7h18M3 12h18M3 17h18"
							/>
						</svg>
						<span>{{ __("Switch To Desk") }}</span>
					</button>
					<hr class="my-1 border-gray-100" />
					<button
						@click="lockSession()"
						class="w-full text-start px-4 py-2.5 text-sm text-gray-700 hover:bg-amber-50 flex items-center gap-3 transition-colors"
					>
						<svg
							class="w-5 h-5 text-amber-600"
							fill="none"
							stroke="currentColor"
							viewBox="0 0 24 24"
						>
							<path
								stroke-linecap="round"
								stroke-linejoin="round"
								stroke-width="2"
								d="M12 15v2m-6 4h12a2 2 0 002-2v-6a2 2 0 00-2-2H6a2 2 0 00-2 2v6a2 2 0 002 2zm10-10V7a4 4 0 00-8 0v4h8z"
							/>
						</svg>
						<span>{{ __("Lock Screen") }}</span>
					</button>
				</template>
				<template #additional-actions>
					<button
						v-if="canAccessShiftActions"
						@click="handleCloseShift()"
						class="w-full text-start px-4 py-2.5 text-sm text-gray-700 hover:bg-orange-50 flex items-center gap-3 transition-colors"
					>
						<svg
							class="w-5 h-5 text-orange-600"
							fill="none"
							stroke="currentColor"
							viewBox="0 0 24 24"
						>
							<path
								stroke-linecap="round"
								stroke-linejoin="round"
								stroke-width="2"
								d="M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z"
							/>
						</svg>
						<span>{{ __("Close Shift") }}</span>
					</button>
				</template>
			</POSHeader>

			<!-- Main Content: Responsive Layout -->
			<div
				v-if="shiftStore.hasOpenShift"
				class="flex-1 flex overflow-hidden relative"
			>
				<!-- Icon-Only Management Slider - Always Visible -->
				<ManagementSlider @menu-clicked="handleManagementMenuClick" />

				<!-- Main Content Container -->
				<div
					ref="containerRef"
					class="flex-1 flex flex-col lg:flex-row overflow-hidden relative"
				>
					<!-- Mobile Tab Navigation -->
					<div
						class="lg:hidden bg-white border-b border-gray-200 flex shadow-sm sticky top-0 z-[100]"
					>
						<button
							@click="handleTabSwitch('items')"
							:class="[
								'flex-1 px-3 py-3 text-sm font-semibold transition-[color,background-color,border-color] duration-100 relative touch-manipulation',
								uiStore.mobileActiveTab === 'items'
									? 'text-blue-600 border-b-3 border-blue-600 bg-blue-50'
									: 'text-gray-600 hover:text-gray-800 hover:bg-gray-50 active:bg-gray-100',
							]"
							:aria-label="__('View items')"
							:aria-selected="uiStore.mobileActiveTab === 'items'"
							role="tab"
						>
							<div class="flex items-center justify-center gap-1.5">
								<svg
									class="w-5 h-5"
									fill="none"
									stroke="currentColor"
									viewBox="0 0 24 24"
								>
									<path
										stroke-linecap="round"
										stroke-linejoin="round"
										stroke-width="2"
										d="M20 7l-8-4-8 4m16 0l-8 4m8-4v10l-8 4m0-10L4 7m8 4v10M4 7v10l8 4"
									/>
								</svg>
								<span>{{ __("Items") }}</span>
							</div>
						</button>
						<button
							@click="handleTabSwitch('cart')"
							:class="[
								'flex-1 px-3 py-3 text-sm font-semibold transition-[color,background-color,border-color] duration-100 relative touch-manipulation',
								uiStore.mobileActiveTab === 'cart'
									? 'text-blue-600 border-b-3 border-blue-600 bg-blue-50'
									: 'text-gray-600 hover:text-gray-800 hover:bg-gray-50 active:bg-gray-100',
							]"
							:aria-label="__('View cart')"
							:aria-selected="uiStore.mobileActiveTab === 'cart'"
							role="tab"
						>
							<div class="flex items-center justify-center gap-1.5">
								<svg
									class="w-5 h-5"
									fill="none"
									stroke="currentColor"
									viewBox="0 0 24 24"
								>
									<path
										stroke-linecap="round"
										stroke-linejoin="round"
										stroke-width="2"
										d="M16 11V7a4 4 0 00-8 0v4M5 9h14l1 12H4L5 9z"
									/>
								</svg>
								<span>{{ __("Cart") }}</span>
								<span
									v-if="cartStore.itemCount > 0"
									class="bg-blue-600 text-white text-[10px] font-bold rounded-full min-w-[20px] h-5 px-1.5 flex items-center justify-center shadow-sm"
								>
									{{ cartStore.itemCount }}
								</span>
							</div>
						</button>
					</div>

					<!-- Left: Items Selector (Desktop) / Tab Content (Mobile) -->
					<keep-alive>
						<div
							v-if="uiStore.isDesktop || uiStore.mobileActiveTab === 'items'"
							:style="{
								width: uiStore.isDesktop ? uiStore.leftPanelWidth + 'px' : '100%',
							}"
							:class="[
								'flex flex-col bg-white overflow-hidden',
								uiStore.isDesktop ? 'flex-shrink-0' : 'flex-1',
							]"
							style="contain: layout style paint"
						>
							<ItemsSelector
								ref="itemsSelectorRef"
								:pos-profile="shiftStore.profileName"
								:cart-items="cartStore.invoiceItems"
								:currency="shiftStore.profileCurrency"
								@item-selected="handleItemSelected"
							/>
						</div>
					</keep-alive>

					<!-- Draggable Divider (Desktop Only) -->
					<div
						v-if="uiStore.isDesktop"
						ref="dividerRef"
						role="separator"
						aria-orientation="vertical"
						@pointerdown="startResize"
						class="w-1 bg-gray-200 hover:bg-blue-400 cursor-col-resize relative flex-shrink-0 transition-[background-color] duration-100 hidden lg:block"
						:class="{
							'bg-blue-500': uiStore.isResizing,
							'pointer-events-none opacity-0': uiStore.isAnyDialogOpen,
							'z-[1]': !uiStore.isAnyDialogOpen,
						}"
					>
						<div
							class="absolute inset-y-0 -left-2 -right-2"
							style="cursor: col-resize"
						></div>
						<div
							class="absolute top-1/2 left-1/2 transform -translate-x-1/2 -translate-y-1/2 w-1 h-12 bg-gray-400 rounded-full"
							:class="{
								'bg-blue-600': uiStore.isResizing,
								'bg-blue-500': !uiStore.isResizing,
							}"
							style="transition: background-color 0.1s ease; opacity: 0.8"
						></div>
					</div>

					<!-- Right: Invoice Cart (Desktop) / Tab Content (Mobile) -->
					<keep-alive>
						<div
							v-if="uiStore.isDesktop || uiStore.mobileActiveTab === 'cart'"
							:class="[
								'flex flex-col bg-gray-50 overflow-hidden',
								uiStore.isDesktop ? 'flex-1' : 'flex-1',
							]"
							style="min-width: 300px; contain: layout style paint"
						>
							<RfidTray v-if="rfidStore.enabled" />
							<div
								v-if="cartStore.exchange"
								class="mx-2 mt-2 flex items-center gap-3 rounded-lg border border-amber-300 bg-amber-50 px-3 py-2"
							>
								<FeatherIcon name="repeat" class="h-5 w-5 flex-shrink-0 text-amber-700" />
								<p class="min-w-0 flex-1 truncate text-start text-sm font-semibold text-amber-900">
									{{ cartStore.exchange.items.map((i) => `${i.item_name} x ${i.qty}`).join(", ") }}
								</p>
								<span class="whitespace-nowrap text-sm font-bold text-amber-900">
									{{ formatMoney(cartStore.exchange.total, shiftStore.profileCurrency || undefined) }}
								</span>
								<button
									type="button"
									class="text-amber-700 hover:text-blue-600"
									:title="__('Edit exchange items')"
									@click="showEditExchange = true"
								>
									<FeatherIcon name="edit-2" class="h-4 w-4" />
								</button>
								<button
									type="button"
									class="text-amber-700 hover:text-red-600"
									:title="__('Cancel exchange')"
									@click="cancelExchange"
								>
									<FeatherIcon name="x" class="h-4 w-4" />
								</button>
							</div>
							<InvoiceCart
								class="flex-1 min-h-0"
								:items="cartStore.invoiceItems"
								:customer="cartStore.customer"
								:subtotal="cartStore.subtotal"
								:tax-amount="cartStore.totalTax"
								:discount-amount="cartStore.totalDiscount"
								:grand-total="cartStore.grandTotal"
								:pos-profile="shiftStore.profileName"
								:currency="shiftStore.profileCurrency"
								:applied-offers="cartStore.appliedOffers"
								:warehouses="profileWarehouses"
								@update-quantity="cartStore.updateItemQuantity"
								@remove-item="
									(itemCode, uom) => cartStore.removeItem(itemCode, uom)
								"
								@select-customer="handleCustomerSelected"
								@create-customer="handleCreateCustomer"
								@edit-customer="handleEditCustomer"
								@proceed-to-payment="handleProceedToPayment"
								@clear-cart="handleClearCart"
								@save-draft="handleSaveDraft"
								@apply-coupon="uiStore.showCouponDialog = true"
								@show-offers="uiStore.showOffersDialog = true"
								@remove-offer="
									(offer) =>
										cartStore.removeOffer(
											offer,
											shiftStore.currentProfile,
											offersDialogRef.value
										)
								"
								@update-uom="cartStore.changeItemUOM"
								@edit-item="handleEditItem"
								@view-shift="uiStore.showOpenShiftDialog = true"
								@show-drafts="openDraftDialog"
								@show-history="openHistoryDialog"
								@show-return="openReturnDialog"
								@close-shift="handleCloseShift"
								@show-approvals="showApprovals = true"
							/>
						</div>
					</keep-alive>

					<!-- Mobile Floating Cart Button -->
					<button
						v-if="
							!uiStore.isDesktop &&
							uiStore.mobileActiveTab === 'items' &&
							cartStore.itemCount > 0
						"
						@click="uiStore.setMobileTab('cart')"
						class="lg:hidden fixed bottom-20 end-4 bg-gradient-to-r from-blue-600 to-blue-700 text-white rounded-full p-4 shadow-2xl hover:shadow-3xl hover:from-blue-700 hover:to-blue-800 active:from-blue-800 active:to-blue-900 transition-[background,box-shadow,transform] duration-200 z-50 touch-manipulation active:scale-95 ring-4 ring-blue-100"
						:aria-label="__('View cart with {0} items', [cartStore.itemCount])"
					>
						<div class="relative">
							<svg
								class="w-7 h-7"
								fill="none"
								stroke="currentColor"
								viewBox="0 0 24 24"
								stroke-width="2.5"
							>
								<path
									stroke-linecap="round"
									stroke-linejoin="round"
									d="M16 11V7a4 4 0 00-8 0v4M5 9h14l1 12H4L5 9z"
								/>
							</svg>
							<span
								class="absolute -top-2 -end-2 bg-red-500 text-white text-xs font-bold rounded-full min-w-[22px] h-[22px] px-1 flex items-center justify-center shadow-lg animate-pulse"
							>
								{{ cartStore.itemCount }}
							</span>
						</div>
					</button>

					<!-- PWA Install Badge (Mobile Only) -->
					<InstallAppBadge />
				</div>
			</div>

			<!-- No Shift Placeholder -->
			<div
				v-else
				class="flex-1 flex items-center justify-center bg-gray-50"
			>
				<div class="text-center">
					<div
						class="mx-auto flex items-center justify-center h-24 w-24 rounded-full bg-blue-100"
					>
						<svg
							class="h-12 w-12 text-blue-600"
							fill="none"
							stroke="currentColor"
							viewBox="0 0 24 24"
						>
							<path
								stroke-linecap="round"
								stroke-linejoin="round"
								stroke-width="2"
								d="M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z"
							/>
						</svg>
					</div>
					<h3 class="mt-4 text-lg font-medium text-gray-900">
						{{ __("Welcome to POS Next") }}
					</h3>
					<p class="mt-2 text-sm text-gray-500">
						{{ __("Please open a shift to start making sales") }}
					</p>
					<Button
						variant="solid"
						theme="blue"
						@click="uiStore.showOpenShiftDialog = true"
						class="mt-6"
					>
						{{ __("Open Shift") }}
					</Button>
				</div>
			</div>

			<!-- Payment Dialog -->
			<PaymentDialog
				v-model="uiStore.showPaymentDialog"
				:grand-total="cartStore.grandTotal"
				:subtotal="cartStore.subtotal"
				:pos-profile="shiftStore.profileName"
				:currency="shiftStore.profileCurrency"
				:is-offline="offlineStore.isOffline"
				:allow-partial-payment="posSettingsStore.allowPartialPayment"
				:allow-credit-sale="posSettingsStore.allowCreditSale"
				:allow-customer-credit-payment="posSettingsStore.allowCustomerCreditPayment"
				:allow-write-off="posSettingsStore.allowWriteOffChange"
				:write-off-limit="shiftStore.writeOffLimit"
				:customer="cartStore.customer"
				:company="shiftStore.profileCompany"
				:additional-discount="
					cartStore.roundPayableActive ? cartStore.billDiscount : cartStore.additionalDiscount
				"
				:round-payable="cartStore.roundPayableActive"
				:rounded-discount="cartStore.roundedBillDiscount"
				:discount-base="
					cartStore.roundPayableActive ? cartStore.fullPriceTotals.gross : cartStore.subtotal
				"
				:items="cartStore.invoiceItems"
				:tax-amount="cartStore.totalTax"
				:discount-amount="cartStore.totalDiscount"
				:target-doctype="cartStore.targetDoctype"
				:is-submitting="cartStore.isSubmitting"
				:applied-offer-count="cartStore.appliedOffers.length"
				:exchange-amount="cartStore.exchange?.total || 0"
				:exchange-keep-credit="Boolean(cartStore.exchange?.keep_credit)"
				:exchange-can-keep-credit="exchangeCanKeepCredit"
				@update-exchange-keep-credit="setExchangeKeepCredit"
				@payment-completed="handlePaymentCompleted"
				@update-additional-discount="handleAdditionalDiscountUpdate"
				@show-offers="uiStore.showOffersDialog = true"
				@show-coupon="uiStore.showCouponDialog = true"
				@give-approval="handleGiveApproval"
			/>

			<!-- Customer Selection Dialog -->
			<CustomerDialog
				v-model="uiStore.showCustomerDialog"
				:pos-profile="shiftStore.profileName"
				@customer-selected="handleCustomerSelected"
			/>

			<!-- Shift Opening Dialog -->
			<ShiftOpeningDialog
				v-model="uiStore.showOpenShiftDialog"
				@shift-opened="handleShiftOpened"
			/>

			<!-- Shift Closing Dialog -->
			<ShiftClosingDialog
				v-model="uiStore.showCloseShiftDialog"
				:opening-shift="shiftStore.currentShift?.name"
				@shift-closed="handleShiftClosed"
			/>

			<!-- Draft Invoices Dialog -->
			<DraftInvoicesDialog
				v-model="uiStore.showDraftDialog"
				:currency="shiftStore.profileCurrency"
				:allow-print-draft-invoices="posSettingsStore.allowPrintDraftInvoices"
				@load-draft="handleLoadDraft"
				@drafts-updated="draftsStore.updateDraftsCount"
			/>

			<!-- Return Invoice Dialog -->
			<ReturnInvoiceDialog
				v-model="uiStore.showReturnDialog"
				:pos-profile="shiftStore.profileName"
				:pos-opening-shift="shiftStore.currentShift?.name"
				:currency="shiftStore.profileCurrency"
				@return-created="handleReturnCreated"
				@exchange-started="handleExchangeStarted"
			/>

			<!-- Edit the clothes of an exchange already in the cart -->
			<ReturnWithoutInvoiceDialog
				v-model="showEditExchange"
				:pos-profile="shiftStore.profileName"
				:pos-opening-shift="shiftStore.currentShift?.name"
				:currency="shiftStore.profileCurrency"
				:exchange="cartStore.exchange"
				@exchange-started="handleExchangeEdited"
			/>

			<!-- Goods on approval (RFID counter): give the cart's pieces unpaid, settle later -->
			<ApprovalGiveDialog
				v-model="showApprovalGive"
				:customer="cartStore.customer"
				:items="approvalItems"
				:total="cartStore.grandTotal"
				:currency="shiftStore.profileCurrency"
				@given="handleApprovalGiven"
			/>
			<ApprovalSettleDialog
				v-model="showApprovals"
				:pos-profile="shiftStore.profileName"
				:pos-opening-shift="shiftStore.currentShift?.name"
				:currency="shiftStore.profileCurrency"
				@settled="handleApprovalSettled"
				@print="printApprovalDoc"
			/>

			<!-- Coupon Dialog -->
			<CouponDialog
				v-model="uiStore.showCouponDialog"
				:subtotal="cartStore.subtotal"
				:tax-amount="cartStore.totalTax"
				:grand-total="cartStore.grandTotal"
				:items="cartStore.invoiceItems"
				:pos-profile="shiftStore.profileName"
				:customer="cartStore.customer?.name || cartStore.customer"
				:company="shiftStore.profileCompany"
				:currency="shiftStore.profileCurrency"
				:applied-coupon="cartStore.appliedCoupon"
				@discount-applied="handleDiscountApplied"
				@discount-removed="handleDiscountRemoved"
			/>

			<!-- Offers Dialog -->
			<OffersDialog
				ref="offersDialogRef"
				v-model="uiStore.showOffersDialog"
				:subtotal="cartStore.subtotal"
				:items="cartStore.invoiceItems"
				:pos-profile="shiftStore.profileName"
				:customer="cartStore.customer?.name || cartStore.customer"
				:company="shiftStore.profileCompany"
				:currency="shiftStore.profileCurrency"
				:applied-offers="cartStore.appliedOffers"
				:declined-offers="cartStore.declinedOffers"
				@apply-offer="handleApplyOffer"
				@remove-offer="
					(offer) =>
						cartStore.removeOffer(
							offer,
							shiftStore.currentProfile,
							offersDialogRef.value
						)
				"
			/>

			<!-- Batch/Serial Dialog -->
			<BatchSerialDialog
				v-model="uiStore.showBatchSerialDialog"
				:item="cartStore.pendingItem"
				:quantity="cartStore.pendingItemQty"
				:warehouse="shiftStore.profileWarehouse"
				:pos-profile="cartStore.posProfile"
				@batch-serial-selected="handleBatchSerialSelected"
			/>

			<!-- Generic Item Selection Dialog -->
			<ItemSelectionDialog
				v-model="uiStore.showItemSelectionDialog"
				:item="cartStore.pendingItem"
				:mode="cartStore.selectionMode"
				:pos-profile="shiftStore.profileName"
				:currency="shiftStore.profileCurrency"
				@option-selected="handleOptionSelected"
			/>

			<!-- Invoice History Dialog -->
			<InvoiceHistoryDialog
				v-model="uiStore.showHistoryDialog"
				:pos-profile="shiftStore.profileName"
				:pos-opening-shift="shiftStore.currentShift?.name"
				:currency="shiftStore.profileCurrency"
				@view-invoice="handleViewInvoice"
				@print-invoice="handlePrintInvoice"
				@return-created="handleReturnCreated"
			/>

			<!-- Offline Invoices Dialog -->
			<OfflineInvoicesDialog
				v-model="uiStore.showOfflineInvoicesDialog"
				:is-offline="offlineStore.isOffline"
				:pending-invoices="offlineStore.pendingInvoicesList"
				:is-syncing="offlineStore.isSyncing"
				:progress="offlineStore.syncProgress"
				:bills-on-server="offlineStore.billsOnServer"
				:currency="shiftStore.profileCurrency"
				@sync-all="handleSyncAll"
				@delete-invoice="handleDeleteOfflineInvoice"
				@edit-invoice="handleEditOfflineInvoice"
				@print-invoice="handlePrintInvoice"
				@refresh="offlineStore.loadPendingInvoices"
			/>

			<!-- Create/Edit Customer Dialog -->
			<CreateCustomerDialog
				v-model="uiStore.showCreateCustomerDialog"
				:pos-profile="shiftStore.profileName"
				:initial-name="uiStore.initialCustomerName"
				:customer="editCustomer"
				@customer-created="handleCustomerCreated"
				@customer-updated="handleCustomerUpdated"
			/>

			<!-- Promotion Management -->
			<PromotionManagement
				v-model="showPromotionManagement"
				:pos-profile="shiftStore.profileName"
				:company="shiftStore.profileCompany"
				:currency="shiftStore.profileCurrency"
				@promotion-saved="handlePromotionSaved"
			/>

			<!-- POS Settings -->
			<POSSettings
				v-model="showPOSSettings"
				:pos-profile="shiftStore.profileName"
				:current-warehouse="shiftStore.profileWarehouse"
			/>

			<!-- Stock Lookup Dialog (Products Menu) -->
			<WarehouseAvailabilityDialog
				v-model="showStockLookup"
				mode="search"
				:pos-profile="shiftStore.profileName"
				:company="shiftStore.profileCompany"
			/>

			<!-- Invoice Management -->
			<InvoiceManagement
				v-model="showInvoiceManagement"
				:pos-profile="shiftStore.profileName"
				:currency="shiftStore.profileCurrency"
				:history-invoices="invoiceHistoryData"
				:draft-invoices="draftsStore.drafts"
				@view-invoice="handleViewInvoice"
				@print-invoice="handlePrintInvoice"
				@load-draft="handleLoadDraftFromManagement"
				@delete-draft="handleDeleteDraft"
				@refresh-history="loadInvoiceHistoryData"
			/>

			<!-- Invoice Detail Dialog -->
			<InvoiceDetailDialog
				v-model="showInvoiceDetail"
				:invoice-name="selectedInvoiceForView"
				:pos-profile="shiftStore.profileName"
				:currency="shiftStore.profileCurrency"
				@print-invoice="handlePrintInvoice"
			/>

			<!-- RFID: item picked by hand while tagged pieces are in stock -->
			<Dialog
				:model-value="!!rfidManualPrompt"
				:options="{ title: __('Sell without reading the RFID tag?'), size: 'sm' }"
				@update:model-value="(open) => !open && answerRfidManualPrompt(false)"
			>
				<template #body-content>
					<div v-if="rfidManualPrompt" class="py-3 space-y-2 text-sm text-gray-700">
						<p>
							{{
								__("{0} has {1} piece(s) with an RFID tag in stock (and {2} without).", [
									rfidManualPrompt.item.item_name || rfidManualPrompt.item.item_code,
									rfidManualPrompt.tagged,
									rfidManualPrompt.untagged,
								])
							}}
						</p>
						<p class="text-gray-600">
							{{
								__("If the customer's piece has a tag, put it on the RFID tray instead. Add by hand only for a piece without a tag. Every piece sold by hand is recorded with this bill and your name.")
							}}
						</p>
					</div>
				</template>
				<template #actions>
					<div class="flex flex-col gap-2 w-full">
						<div class="flex gap-2 w-full">
							<Button class="flex-1" variant="subtle" @click="answerRfidManualPrompt(false)">
								{{ __("Scan the tag") }}
							</Button>
							<Button class="flex-1" variant="solid" @click="answerRfidManualPrompt(true)">
								{{ __("Piece has no tag - add") }}
							</Button>
						</div>
						<Button
							v-if="rfidStore.unreadSale"
							class="w-full"
							variant="outline"
							@click="answerRfidManualPrompt('unread')"
						>
							{{ __("It has a tag, but the tag will not read") }}
						</Button>
					</div>
				</template>
			</Dialog>

			<!-- RFID: every piece in stock has a tag, but this piece's tag will not read -->
			<Dialog
				:model-value="!!rfidUnreadPrompt"
				:options="{ title: __('Tag will not read?'), size: 'sm' }"
				@update:model-value="(open) => !open && closeRfidUnread(false)"
			>
				<template #body-content>
					<!-- pointerdown.stop: the dialog overlay would otherwise keep these inputs from taking focus -->
					<div v-if="rfidUnreadPrompt" class="py-3 space-y-3 text-sm text-gray-700" @pointerdown.stop>
						<p>
							{{
								__("Every piece of {0} in stock carries an RFID tag. Put the piece on the tray first. Sell it by hand only if its tag is damaged or missing.", [
									rfidUnreadPrompt.name,
								])
							}}
						</p>
						<p v-if="rfidUnreadPrompt.qty > 1" class="font-medium">
							{{ __("Pieces without a tag read: {0}", [rfidUnreadPrompt.qty]) }}
						</p>
						<div class="flex gap-2" v-if="!rfidUnreadRequest || rfidUnreadRequest.status !== 'Pending'">
							<button
								v-for="reason in rfidStore.unreadReasons"
								:key="reason"
								type="button"
								class="flex-1 h-9 rounded-lg border text-sm font-medium"
								:class="
									rfidUnreadForm.reason === reason
										? 'bg-blue-600 border-blue-600 text-white'
										: 'bg-white border-gray-300 text-gray-700'
								"
								@click="rfidUnreadForm.reason = reason"
							>
								{{ __(reason) }}
							</button>
						</div>
						<input
							v-if="!rfidUnreadRequest || rfidUnreadRequest.status !== 'Pending'"
							v-model="rfidUnreadForm.note"
							type="text"
							class="w-full h-9 px-3 rounded-lg border border-gray-300 text-sm"
							:placeholder="__('Note (optional), e.g. tag torn')"
						/>
						<div
							v-if="rfidUnreadMode === 'pin' && rfidUnreadRequest && rfidUnreadRequest.status === 'Pending'"
							class="space-y-2 rounded-lg bg-blue-50 p-3"
						>
							<p class="text-xs text-blue-800">
								{{
									__("PIN sent to {0} approver(s){1}. Valid till {2}. They can also approve from the notification; this screen moves on by itself.", [
										rfidUnreadRequest.sent_to,
										rfidUnreadRequest.whatsapp ? __(" by WhatsApp and notification") : __(" as a notification"),
										rfidUnreadValidTill,
									])
								}}
							</p>
							<input
								v-model="rfidUnreadForm.pin"
								type="text"
								inputmode="numeric"
								maxlength="6"
								autocomplete="one-time-code"
								class="w-full h-11 px-3 rounded-lg border border-gray-300 text-center text-lg tracking-[0.4em] font-semibold"
								:placeholder="__('6 digit PIN')"
								@keydown.enter="confirmRfidUnreadPin"
							/>
						</div>
						<button
							v-if="rfidStore.unreadApproval === 'pin_or_password' && !(rfidUnreadRequest && rfidUnreadRequest.status === 'Pending')"
							type="button"
							class="text-xs text-blue-600 underline"
							@click="rfidUnreadUseLogin = !rfidUnreadUseLogin"
						>
							{{ rfidUnreadUseLogin ? __("Use a PIN instead") : __("Approver is here: use their login instead") }}
						</button>
						<div v-if="rfidUnreadMode === 'password'" class="space-y-2 rounded-lg bg-gray-50 p-3">
							<p class="text-xs font-medium text-gray-600">{{ __("Approver login") }}</p>
							<input
								v-model="rfidUnreadForm.manager"
								type="text"
								autocomplete="off"
								class="w-full h-9 px-3 rounded-lg border border-gray-300 text-sm"
								:placeholder="__('Approver login (email)')"
							/>
							<input
								v-model="rfidUnreadForm.password"
								type="password"
								autocomplete="new-password"
								class="w-full h-9 px-3 rounded-lg border border-gray-300 text-sm"
								:placeholder="__('Approver password')"
								@keydown.enter="approveRfidUnread"
							/>
						</div>
						<p class="text-xs text-gray-500">
							{{ __("The tag left in the system is closed by the next stock count of this item.") }}
						</p>
						<p v-if="rfidUnreadError" class="text-sm text-red-600">{{ rfidUnreadError }}</p>
					</div>
				</template>
				<template #actions>
					<div class="flex gap-2 w-full">
						<Button class="flex-1" variant="subtle" @click="closeRfidUnread(false)">
							{{ __("Scan the tag") }}
						</Button>
						<Button class="flex-1" variant="solid" :loading="rfidUnreadBusy" @click="rfidUnreadPrimary">
							{{ rfidUnreadPrimaryLabel }}
						</Button>
					</div>
				</template>
			</Dialog>

			<!-- Clear Cart Confirmation Dialog -->
			<Dialog
				v-model="uiStore.showClearCartDialog"
				:options="{ title: __('Clear Cart?'), size: 'xs' }"
			>
				<template #body-content>
					<div class="py-3">
						<p class="text-sm text-gray-600">
							{{ __("Remove all {0} items from cart?", [cartStore.itemCount]) }}
						</p>
					</div>
				</template>
				<template #actions>
					<div class="flex gap-2 w-full">
						<Button
							class="flex-1"
							variant="subtle"
							@click="uiStore.showClearCartDialog = false"
						>
							{{ __("Cancel") }}
						</Button>
						<Button
							class="flex-1"
							variant="solid"
							theme="red"
							@click="confirmClearCart"
						>
							{{ __("Clear All") }}
						</Button>
					</div>
				</template>
			</Dialog>

			<!-- Logout Confirmation Dialog -->
			<Dialog
				v-model="uiStore.showLogoutDialog"
				:options="{ title: __('Sign Out Confirmation'), size: 'md' }"
				:dismissable="!session.logout.loading"
			>
				<template #body-content>
					<!-- WITH SHIFT OPEN -->
					<div v-if="shiftStore.hasOpenShift" class="px-4 py-5">
						<div class="text-center mb-6">
							<div
								class="mx-auto flex items-center justify-center h-16 w-16 rounded-full bg-gradient-to-br from-red-100 to-red-200 shadow-md mb-4"
							>
								<svg
									class="h-8 w-8 text-red-600"
									fill="none"
									stroke="currentColor"
									viewBox="0 0 24 24"
								>
									<path
										stroke-linecap="round"
										stroke-linejoin="round"
										stroke-width="2"
										d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z"
									/>
								</svg>
							</div>
							<h3 class="text-lg font-bold text-red-600 mb-2">
								{{ __("Your Shift is Still Open!") }}
							</h3>
							<p class="text-sm text-gray-600 max-w-sm mx-auto">
								{{
									__("Close your shift first to save all transactions properly")
								}}
							</p>
						</div>

						<!-- Action Buttons -->
						<div class="space-y-3 max-w-md mx-auto">
							<!-- Recommended Action - BLUE -->
							<button
								@click="logoutWithCloseShift"
								:disabled="session.logout.loading"
								class="w-full flex items-center justify-center px-5 py-4 bg-gradient-to-r from-blue-600 to-blue-700 hover:from-blue-700 hover:to-blue-800 text-white font-semibold rounded-lg shadow-lg hover:shadow-blue-500/30 transition-[background,box-shadow,opacity,transform] duration-200 disabled:opacity-50 disabled:cursor-not-allowed transform hover:scale-[1.02] active:scale-[0.98]"
							>
								<svg
									class="w-5 h-5 me-2"
									fill="none"
									stroke="currentColor"
									viewBox="0 0 24 24"
								>
									<path
										stroke-linecap="round"
										stroke-linejoin="round"
										stroke-width="2"
										d="M9 12l2 2 4-4M7.835 4.697a3.42 3.42 0 001.946-.806 3.42 3.42 0 014.438 0 3.42 3.42 0 001.946.806 3.42 3.42 0 013.138 3.138 3.42 3.42 0 00.806 1.946 3.42 3.42 0 010 4.438 3.42 3.42 0 00-.806 1.946 3.42 3.42 0 01-3.138 3.138 3.42 3.42 0 00-1.946.806 3.42 3.42 0 01-4.438 0 3.42 3.42 0 00-1.946-.806 3.42 3.42 0 01-3.138-3.138 3.42 3.42 0 00-.806-1.946 3.42 3.42 0 010-4.438 3.42 3.42 0 00.806-1.946 3.42 3.42 0 013.138-3.138z"
									/>
								</svg>
								{{ __("Close Shift & Sign Out") }}
							</button>

							<!-- Alternative Actions -->
							<div class="grid grid-cols-2 gap-2">
								<button
									@click="confirmLogout"
									:disabled="session.logout.loading"
									class="px-4 py-3 bg-gradient-to-r from-red-500 to-red-600 hover:from-red-600 hover:to-red-700 text-white font-semibold text-sm rounded-lg shadow-md hover:shadow-red-500/30 transition-[background,box-shadow,opacity] duration-200 disabled:opacity-50 disabled:cursor-not-allowed"
								>
									{{ __("Skip & Sign Out") }}
								</button>
								<button
									@click="uiStore.showLogoutDialog = false"
									:disabled="session.logout.loading"
									class="px-4 py-3 bg-white hover:bg-gray-50 text-gray-700 font-semibold text-sm rounded-lg transition-[background-color,border-color,opacity] duration-200 disabled:opacity-50 disabled:cursor-not-allowed border border-gray-300 hover:border-gray-400"
								>
									{{ __("Cancel") }}
								</button>
							</div>
						</div>
					</div>

					<!-- WITHOUT SHIFT (Simple confirmation) -->
					<div v-else class="px-4 py-5">
						<div class="text-center mb-6">
							<div
								class="mx-auto flex items-center justify-center h-16 w-16 rounded-full bg-gradient-to-br from-red-100 to-red-200 shadow-md mb-4"
							>
								<svg
									class="h-8 w-8 text-red-600"
									fill="none"
									stroke="currentColor"
									viewBox="0 0 24 24"
								>
									<path
										stroke-linecap="round"
										stroke-linejoin="round"
										stroke-width="2"
										d="M17 16l4-4m0 0l-4-4m4 4H7m6 4v1a3 3 0 01-3 3H6a3 3 0 01-3-3V7a3 3 0 013-3h4a3 3 0 013 3v1"
									/>
								</svg>
							</div>
							<h3 class="text-lg font-bold text-red-600 mb-2">
								{{ __("Sign Out?") }}
							</h3>
							<p class="text-sm text-gray-600">
								{{ __("You will be logged out of POS Next") }}
							</p>
						</div>

						<div class="grid grid-cols-2 gap-3 max-w-sm mx-auto">
							<button
								@click="uiStore.showLogoutDialog = false"
								:disabled="session.logout.loading"
								class="px-5 py-4 bg-blue-600 hover:bg-blue-700 text-white font-semibold rounded-lg shadow-md hover:shadow-blue-500/30 transition-[background-color,box-shadow,opacity,transform] duration-200 disabled:opacity-50 transform hover:scale-[1.02] active:scale-[0.98]"
							>
								{{ __("Cancel") }}
							</button>
							<button
								@click="confirmLogout"
								:disabled="session.logout.loading"
								class="px-5 py-4 bg-gradient-to-r from-red-600 to-red-700 hover:from-red-700 hover:to-red-800 text-white font-semibold rounded-lg shadow-lg hover:shadow-red-500/30 transition-[background,box-shadow,opacity,transform] duration-200 disabled:opacity-50 disabled:cursor-not-allowed transform hover:scale-[1.02] active:scale-[0.98]"
							>
								<span v-if="!session.logout.loading">{{ __("Sign Out") }}</span>
								<span v-else class="flex items-center justify-center">
									<svg
										class="animate-spin h-5 w-5 me-2"
										fill="none"
										viewBox="0 0 24 24"
									>
										<circle
											class="opacity-25"
											cx="12"
											cy="12"
											r="10"
											stroke="currentColor"
											stroke-width="4"
										></circle>
										<path
											class="opacity-75"
											fill="currentColor"
											d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"
										></path>
									</svg>
									{{ __("Signing Out...") }}
								</span>
							</button>
						</div>
					</div>
				</template>
			</Dialog>

			<!-- Success Dialog -->
			<Dialog
				v-model="uiStore.showSuccessDialog"
				:options="{ title: __('Invoice Created Successfully'), size: 'md' }"
			>
				<template #body-content>
					<div class="text-center py-6">
						<div
							class="mx-auto flex items-center justify-center h-12 w-12 rounded-full bg-green-100"
						>
							<svg
								class="h-6 w-6 text-green-600"
								fill="none"
								stroke="currentColor"
								viewBox="0 0 24 24"
							>
								<path
									stroke-linecap="round"
									stroke-linejoin="round"
									stroke-width="2"
									d="M5 13l4 4L19 7"
								/>
							</svg>
						</div>
						<h3 class="mt-4 text-lg font-medium text-gray-900">
							{{
								__("Invoice {0} created successfully!", [uiStore.lastInvoiceName])
							}}
						</h3>
						<p class="mt-2 text-sm text-gray-500">
							{{ __("Paid: {0}", [formatCurrency(uiStore.lastPaidAmount)]) }}
						</p>
					</div>
				</template>
				<template #actions>
					<div class="flex gap-2">
						<Button variant="subtle" @click="uiStore.showSuccessDialog = false">
							{{ __("Close") }}
						</Button>
						<Button
							variant="solid"
							theme="blue"
							@click="
								() => {
									handlePrintInvoice({ name: uiStore.lastInvoiceName });
									uiStore.showSuccessDialog = false;
								}
							"
						>
							{{ __("Print Invoice") }}
						</Button>
					</div>
				</template>
			</Dialog>

			<!-- Error Dialog -->
			<Dialog
				v-model="uiStore.showErrorDialog"
				:options="{ title: uiStore.errorDialogTitle || __('Error'), size: 'md' }"
			>
				<template #body-content>
					<div class="py-3">
						<p class="text-sm text-gray-700 whitespace-pre-line">
							{{ uiStore.errorDialogMessage || __("An unexpected error occurred.") }}
						</p>
						<div
							v-if="uiStore.errorDetails"
							class="mt-3 pt-3 border-t border-gray-200"
						>
							<p class="text-xs text-gray-500">{{ uiStore.errorDetails }}</p>
						</div>
					</div>
				</template>
				<template #actions>
					<div class="flex justify-between items-center w-full">
						<Button
							v-if="
								uiStore.errorRetryAction === 'sync' &&
								uiStore.errorRetryActionData?.failedInvoiceId
							"
							variant="outline"
							theme="red"
							@click="handleDeleteFailedInvoice"
						>
							{{ __("Delete Invoice") }}
						</Button>
						<div v-else></div>
						<div class="flex gap-2">
							<Button variant="subtle" @click="uiStore.clearError()">
								{{ __("Close") }}
							</Button>
							<Button
								v-if="uiStore.errorRetryAction"
								variant="solid"
								@click="handleErrorRetry"
							>
								{{ __("Try Again") }}
							</Button>
						</div>
					</div>
				</template>
			</Dialog>

			<!-- Clear Cache Overlay -->
			<ClearCacheOverlay
				ref="clearCacheOverlayRef"
				:show="showClearCacheDialog"
				@cancel="showClearCacheDialog = false"
				@confirm="confirmClearCache"
			/>

		</template>

		<!-- Session Lock Screen (outside v-if/v-else so it renders even during loading) -->
		<SessionLockScreen />
	</div>
</template>

<script>
// Module-scoped init guard — prevents redundant heavy initialization
// when component remounts due to translationVersion changes.
// Tracks the profile+shift key so a user/shift change correctly re-initializes.
let _initializedKey = null;
let _posInitPromise = null;
</script>

<script setup>
import ShiftClosingDialog from "@/components/ShiftClosingDialog.vue";
import ShiftOpeningDialog from "@/components/ShiftOpeningDialog.vue";
import ClearCacheOverlay from "@/components/common/ClearCacheOverlay.vue";
import SessionLockScreen from "@/components/common/SessionLockScreen.vue";
import LoadingSpinner from "@/components/common/LoadingSpinner.vue";
import ManagementSlider from "@/components/pos/ManagementSlider.vue";
import POSHeader from "@/components/pos/POSHeader.vue";
import BatchSerialDialog from "@/components/sale/BatchSerialDialog.vue";
import CouponDialog from "@/components/sale/CouponDialog.vue";
import CreateCustomerDialog from "@/components/sale/CreateCustomerDialog.vue";
import CustomerDialog from "@/components/sale/CustomerDialog.vue";
import DraftInvoicesDialog from "@/components/sale/DraftInvoicesDialog.vue";
import InvoiceCart from "@/components/sale/InvoiceCart.vue";
import RfidTray from "@/components/sale/RfidTray.vue";
import InvoiceHistoryDialog from "@/components/sale/InvoiceHistoryDialog.vue";
import ItemSelectionDialog from "@/components/sale/ItemSelectionDialog.vue";
import ItemsSelector from "@/components/sale/ItemsSelector.vue";
import OffersDialog from "@/components/sale/OffersDialog.vue";
import OfflineInvoicesDialog from "@/components/sale/OfflineInvoicesDialog.vue";
import PaymentDialog from "@/components/sale/PaymentDialog.vue";
import PromotionManagement from "@/components/sale/PromotionManagement.vue";
import ReturnInvoiceDialog from "@/components/sale/ReturnInvoiceDialog.vue";
import ReturnWithoutInvoiceDialog from "@/components/sale/ReturnWithoutInvoiceDialog.vue";
import ApprovalGiveDialog from "@/components/sale/ApprovalGiveDialog.vue";
import ApprovalSettleDialog from "@/components/sale/ApprovalSettleDialog.vue";
import { formatCurrency as formatMoney } from "@/utils/currency";
import WarehouseAvailabilityDialog from "@/components/sale/WarehouseAvailabilityDialog.vue";
import POSSettings from "@/components/settings/POSSettings.vue";
import InvoiceManagement from "@/components/invoices/InvoiceManagement.vue";
import InvoiceDetailDialog from "@/components/invoices/InvoiceDetailDialog.vue";
import { useRealtimeStock } from "@/composables/useRealtimeStock";
import { useSessionLock } from "@/composables/useSessionLock";
import { usePOSEvents } from "@/composables/usePOSEvents";
import { useLocale } from "@/composables/useLocale";
import { session } from "@/data/session";
import { useUserData } from "@/data/user";
import { isConnectionError, removeUnconfirmed, unconfirmedBills } from "@/utils/checkoutId";
import { parseError } from "@/utils/errorHandler";
import { cleanupUserSession } from "@/utils/sessionCleanup";
import { offlineWorker } from "@/utils/offline/workerClient";
import { cacheOfflineReceiptPayload } from "@/utils/offline/offlineReceiptCache";
import { cacheInvoiceHistory, getCachedInvoiceHistory } from "@/utils/offline/sync";
import {
	isOfflineCustomer,
	offlineCreditLimitProblem,
	offlineCustomerDetails,
	resolveOfflineCustomer,
	watchCounterData,
} from "@/utils/offline/counterData";
import {
	closePrintWindow,
	hydrateLocalOnlyInvoice,
	openPrintWindow,
	printInvoice,
	printInvoiceByName,
	printWithSilentFallback,
} from "@/utils/printInvoice";
import { qzConnected, connect as qzConnect, disconnect as qzDisconnect } from "@/utils/qzTray";

import { Button, Dialog, FeatherIcon, createResource } from "frappe-ui";
import { call } from "@/utils/apiWrapper";
import { computed, onMounted, onUnmounted, ref, watch } from "vue";
import { useToast } from "@/composables/useToast";

import { useCustomerSearchStore } from "@/stores/customerSearch";
import { useItemSearchStore } from "@/stores/itemSearch";
import { useStockStore } from "@/stores/stock";
// Pinia Stores
import { usePOSCartStore } from "@/stores/posCart";
import { usePOSDraftsStore } from "@/stores/posDrafts";
import { usePOSSettingsStore } from "@/stores/posSettings";
import { usePosRfidStore } from "@/stores/posRfid";
import { usePOSShiftStore } from "@/stores/posShift";
import { usePOSSyncStore } from "@/stores/posSync";
import { usePOSUIStore } from "@/stores/posUI";
import { useBootstrapStore } from "@/stores/bootstrap";
import { logger } from "@/utils/logger";
import { shouldValidateItemStock } from "@/utils/stockValidator";

// Initialize stores
const cartStore = usePOSCartStore();
const shiftStore = usePOSShiftStore();
const rfidStore = usePosRfidStore();
const uiStore = usePOSUIStore();
const offlineStore = usePOSSyncStore();
const draftsStore = usePOSDraftsStore();
const posSettingsStore = usePOSSettingsStore();
const itemStore = useItemSearchStore();
const stockStore = useStockStore();
const customerSearchStore = useCustomerSearchStore();
const bootstrapStore = useBootstrapStore();
// Note: settingsStore is an alias to posSettingsStore (same Pinia store singleton)
const settingsStore = posSettingsStore;

// Real-time stock updates
const { onStockUpdate } = useRealtimeStock();

// Session lock (inactivity + tab-refocus)
const {
	lock: lockSession,
	configure: configureSessionLock,
	startActivityTracking,
	stopActivityTracking,
} = useSessionLock();

// POS Events system
const {
	onWarehouseChanged,
	onPricingChanged,
	onStockPolicyChanged,
	onSettingsChanged,
	onSalesOperationsChanged,
} = usePOSEvents();

// Initialize toast
const { showSuccess, showError, showWarning } = useToast();

// Initialize logger
const log = logger.create("POSSale");

// User data composable
const { userName, userImage } = useUserData();

// Locale composable for RTL support
const { isRTL } = useLocale();

// Component refs
const itemsSelectorRef = ref(null);
const offersDialogRef = ref(null);
const containerRef = ref(null);
const dividerRef = ref(null);
const pendingPaymentAfterCustomer = ref(false);
const logoutAfterClose = ref(false);
const editCustomer = ref(null); // Customer being edited (null for create mode)
const showClearCacheDialog = ref(false);
const clearCacheOverlayRef = ref(null);

// Debounce timer for offer reapplication
const offerReapplyTimer = ref(null);

// Performance: Cache previous cart state to avoid unnecessary reapplications
let previousCartHash = "";

// Tracks the in-flight edit of a queued offline invoice. Set by
// handleEditOfflineInvoice, consumed by the offline branch of
// handlePaymentCompleted to supersede the original row, and cleared
// whenever the edit is abandoned (cart cleared without checkout).
let editingOfflineContext = null;

// Helper function to compute cart hash
function computeCartHash() {
	return cartStore.invoiceItems
		.map(
			(i) =>
				`${i.item_code}-${i.quantity}-${i.rate}-${i.discount_percentage || 0}-${
					i.discount_amount || 0
				}-${i.uom || ""}-${i.warehouse || ""}`
		)
		.join("|");
}

// Promotion dialog
const showPromotionManagement = ref(false);

// Settings dialog
const showPOSSettings = ref(false);

// Stock Lookup dialog (Products menu)
const showStockLookup = ref(false);

// Invoice Management dialog
const showInvoiceManagement = ref(false);

// Invoice Detail dialog
const showInvoiceDetail = ref(false);
const selectedInvoiceForView = ref(null);

// Invoice history data (used by InvoiceManagement component)
const invoiceHistoryData = ref([]);

// Stock sync status
const isStockSyncActive = ref(false);

// Warehouses state and resource
const warehousesList = ref([]);

const warehousesResource = createResource({
	url: "pos_next.api.pos_profile.get_warehouses",
	makeParams() {
		return {
			pos_profile: shiftStore.profileName,
		};
	},
	auto: false,
	onSuccess(data) {
		const warehouses = data?.message || data || [];
		warehousesList.value = warehouses;
	},
	onError(error) {
		log.error("Error loading warehouses:", error);
		warehousesList.value = [];
	},
});

// Watch for profile changes to load warehouses
watch(
	() => shiftStore.profileName,
	(newProfile) => {
		if (newProfile) {
			warehousesResource.reload();
		}
	},
	{ immediate: true }
);

// Computed for warehouses - returns all warehouses for the company
const profileWarehouses = computed(() => {
	if (warehousesList.value.length > 0) {
		return warehousesList.value.map((w) => ({
			name: w.name,
			warehouse: w.warehouse_name || w.name,
		}));
	}
	// Fallback to profile warehouse if API hasn't loaded yet
	if (shiftStore.profileWarehouse) {
		return [
			{
				name: shiftStore.profileWarehouse,
				warehouse: shiftStore.profileWarehouse,
			},
		];
	}
	return [];
});

const canAccessShiftActions = computed(() => shiftStore.hasOpenShift);

/** Desk link only for users with the Nexus POS Manager role (from bootstrap API). */
const canSwitchToDesk = computed(() => Boolean(bootstrapStore.data?.can_switch_to_desk));

// Resize state
let resizeState = null;
let bodyStyleSnapshot = null;

// RFID counter mode follows the active POS Profile (no-op on non-RFID sites).
watch(
	() => shiftStore.profileName,
	async (name) => {
		if (!name) return;
		await rfidStore.load(name);
		// Switching from an RFID counter to a plain one must not carry its basket.
		if (!rfidStore.enabled) cartStore.invoiceExtras = {};
	},
	{ immediate: true }
);

onMounted(async () => {
	// Window resize listeners (passive for better performance)
	const handleResize = () => {
		uiStore.setWindowWidth(window.innerWidth);
		updateLayoutBounds();
	};
	window.addEventListener("resize", handleResize, { passive: true });

	// Set up real-time stock update listener
	const cleanup = onStockUpdate(async (stockUpdates) => {
		// Filter updates to only include items from our warehouse(s)
		const profileWarehouses = shiftStore.profileWarehouse
			? [shiftStore.profileWarehouse]
			: warehousesList.value.map((w) => w.warehouse_name || w.name);

		const relevantUpdates = stockUpdates.filter((update) =>
			profileWarehouses.includes(update.warehouse)
		);

		if (relevantUpdates.length > 0) {
			// Apply stock updates - Pinia auto-updates UI!
			stockStore.update(relevantUpdates);
			await offlineWorker.updateStockQuantities(relevantUpdates);
		}
	});

	// Set up POS events listeners
	// Listen to warehouse changes from settings
	onWarehouseChanged(async ({ newWarehouse, oldWarehouse }) => {
		log.info(`Event: Warehouse changed from ${oldWarehouse} to ${newWarehouse}`);
		await handleWarehouseChanged(newWarehouse);
	});

	// Listen to pricing changes from settings
	onPricingChanged(async ({ changes }) => {
		log.info("Event: Pricing settings changed", changes);

		// Update tax_inclusive setting if it changed
		if (changes.hasOwnProperty("tax_inclusive")) {
			const newTaxInclusive = changes.tax_inclusive.new;
			log.info(
				`Updating tax_inclusive from ${changes.tax_inclusive.old} to ${newTaxInclusive}`
			);

			// Update the cart store tax inclusive setting
			cartStore.setTaxInclusive(newTaxInclusive);

			// Reload tax rules to ensure they're applied with the new setting
			// This is critical because tax_inclusive affects how taxes are calculated
			try {
				log.info("Reloading tax rules with new tax_inclusive setting...");
				await cartStore.loadTaxRules(shiftStore.currentShift?.pos_profile, {
					tax_inclusive: newTaxInclusive,
				});
				log.info("Tax rules reloaded successfully");
			} catch (error) {
				log.error("Failed to reload tax rules:", error);
			}
		}

		// Recalculate cart items if there are any
		if (cartStore.invoiceItems.length > 0) {
			cartStore.invoiceItems.forEach((item) => {
				cartStore.recalculateItem(item);
			});
			cartStore.rebuildIncrementalCache();

			const message = changes.hasOwnProperty("tax_inclusive")
				? __("Tax mode updated. Cart recalculated with new tax settings.")
				: __("Discount settings changed. Cart recalculated.");

			showSuccess(message);
		} else if (changes.hasOwnProperty("tax_inclusive")) {
			// Show feedback even if cart is empty
			showSuccess(
				changes.tax_inclusive.new
					? __(
							"Prices are now tax-inclusive. This will apply to new items added to cart."
					  )
					: __(
							"Prices are now tax-exclusive. This will apply to new items added to cart."
					  )
			);
		}
	});

	// Listen to stock policy changes
	onStockPolicyChanged(({ changes, requiresReload }) => {
		log.info("Event: Stock policy changed", changes);

		if (changes.allow_negative_stock) {
			const isNowAllowed = changes.allow_negative_stock.new;

			const message = isNowAllowed
				? __("Negative stock sales are now allowed")
				: __("Negative stock sales are now restricted");

			showSuccess(message);
		}
	});

	// Listen to sales operations changes
	onSalesOperationsChanged(({ changes }) => {
		log.info("Event: Sales operations settings changed", changes);

		// Reload settings in the store to get fresh values
		posSettingsStore.reloadSettings();

		// Show notification for specific important changes
		const changeLabels = {
			allow_credit_sale: __("Credit Sale"),
			allow_return: __("Returns"),
			allow_write_off_change: __("Write Off Change"),
			allow_partial_payment: __("Partial Payment"),
			silent_print: __("Silent Print"),
		};

		const changedSettings = Object.keys(changes)
			.map((key) => changeLabels[key])
			.filter(Boolean)
			.join(", ");

		if (changedSettings) {
			showSuccess(__("{0} settings applied immediately", [changedSettings]));
		}
	});

	// Listen to general settings changes (catch-all for any setting change)
	onSettingsChanged(async ({ changes }) => {
		log.info("Event: Settings changed", changes);

		// Reload settings to ensure all computed properties are fresh
		await posSettingsStore.reloadSettings();

		// Reconfigure session lock in case security settings changed
		configureSessionLock({
			enabled: posSettingsStore.enableSessionLock,
			timeoutMinutes: posSettingsStore.sessionLockTimeout,
		});
	});

	// QZ Tray lifecycle — lazy connect when silent print is enabled
	watch(
		() => posSettingsStore.silentPrint,
		async (enabled) => {
			if (enabled) {
				await qzConnect();
			} else {
				await qzDisconnect();
			}
		},
		{ immediate: true }
	);

	// Store cleanup function for unmount
	onUnmounted(() => {
		cleanup();
		stopActivityTracking();
		qzDisconnect();
	});

	try {
		// Start timers for current time and shift duration
		shiftStore.startTimers();

		// Skip heavy initialization if already completed for this profile+shift
		// (e.g., remount from translationVersion change). Pinia stores are
		// singletons — their state survives component remounts.
		// We include the shift name in the key so that a different user's shift
		// (even on the same POS Profile) correctly triggers re-initialization.
		const currentInitKey = `${shiftStore.profileName}::${shiftStore.currentShift?.name}`;
		if (_initializedKey && _initializedKey === currentInitKey) {
			log.debug("Skipping init — already initialized (remount)");
			startActivityTracking();
			updateLayoutBounds();
			return;
		}

		// If another mount is already running init, wait for it instead of duplicating
		if (_posInitPromise) {
			log.debug("Init already in progress, waiting...");
			try {
				await _posInitPromise;
			} catch {
				// Original caller handles errors; this mount just waits
			}
			if (_initializedKey) startActivityTracking();
			updateLayoutBounds();
			return;
		}

		_posInitPromise = initPOS();
		await _posInitPromise;
		_posInitPromise = null;

		// Start session lock tracking only after POS is fully ready
		if (_initializedKey) startActivityTracking();

		updateLayoutBounds();
	} catch (error) {
		_posInitPromise = null;
		log.error("Error checking shift:", error);
	} finally {
		uiStore.setLoading(false);
	}

	async function initPOS() {
		const hasShift = await shiftStore.checkShift();

		if (!hasShift) {
			uiStore.showOpenShiftDialog = true;
			return;
		}

		if (!shiftStore.currentProfile) return;

		cartStore.posProfile = shiftStore.profileName;
		cartStore.posOpeningShift = shiftStore.currentShift?.name;

		// Set warehouse context early (synchronous, no API call)
		if (shiftStore.profileWarehouse) {
			stockStore.setWarehouse(shiftStore.profileWarehouse);
		}

		// Fire independent operations in parallel while settings load.
		// Settings must complete before tax rules, but the rest are independent.
		const settingsPromise = posSettingsStore.loadSettings(shiftStore.profileName);

		const backgroundOps = Promise.allSettled([
			cartStore.setDefaultCustomer(),
			offlineStore.isOffline
				? offlineStore.checkOfflineCacheAvailability()
				: offlineStore.preloadDataForOffline(shiftStore.currentProfile),
			draftsStore.updateDraftsCount(),
		]);
		// Bills for returns, customer balances: kept for offline use, refreshed every 10 minutes
		watchCounterData(shiftStore.profileName, cartStore.posOpeningShift);

		// Wait for settings (required for tax rules) + all background ops
		const [settingsResult] = await Promise.allSettled([settingsPromise, backgroundOps]);

		if (settingsResult.status === "rejected") {
			log.error("Failed to load POS settings:", settingsResult.reason);
			return;
		}

		log.info("POS Settings loaded:", {
			allowPartialPayment: posSettingsStore.allowPartialPayment,
		});

		// Configure session lock from settings
		configureSessionLock({
			enabled: posSettingsStore.enableSessionLock,
			timeoutMinutes: posSettingsStore.sessionLockTimeout,
		});

		// Load tax rules (depends on settings being loaded)
		await cartStore.loadTaxRules(shiftStore.profileName, posSettingsStore.settings);

		// Bills left from a tab closed while offline: nothing else sends them
		offlineStore.syncLeftoverBills();

		_initializedKey = `${shiftStore.profileName}::${shiftStore.currentShift?.name}`;
	}
});

watch(
	() => shiftStore.hasOpenShift,
	(value) => {
		if (value && typeof window !== "undefined") {
			updateLayoutBounds();
			return;
		}

		uiStore.showDraftDialog = false;
		uiStore.showHistoryDialog = false;
		uiStore.showReturnDialog = false;
	}
);

// Watch for cart changes to re-apply offers
// Comprehensive watcher that detects all cart changes including:
// - Items added/removed (length changes)
// - Quantity changes
// - Rate/price changes
// - Discount changes
// - Item properties that affect offers
watch(
	() => computeCartHash(),
	(newHash) => {
		// Only proceed if there are applied offers
		if (cartStore.appliedOffers.length === 0) {
			return;
		}

		// Skip if cart content hasn't actually changed
		if (newHash === previousCartHash) {
			return;
		}

		previousCartHash = newHash;

		// Clear existing timer to prevent multiple API calls
		if (offerReapplyTimer.value) {
			clearTimeout(offerReapplyTimer.value);
		}

		// Set new timer - reapply offers after 500ms of no changes
		offerReapplyTimer.value = setTimeout(async () => {
			await cartStore.reapplyOffer(shiftStore.currentProfile);
		}, 500);
	}
);

// Watch for customer changes - customer affects which offers are applicable
watch(
	() => cartStore.customer,
	(newCustomer, oldCustomer) => {
		const newCustomerName = newCustomer?.name || newCustomer;
		const oldCustomerName = oldCustomer?.name || oldCustomer;

		// Only reapply if customer actually changed
		if (newCustomerName !== oldCustomerName) {
			// Clear existing timer
			if (offerReapplyTimer.value) {
				clearTimeout(offerReapplyTimer.value);
			}

			// Reapply offers immediately when customer changes
			// This will discover newly eligible offers even if cart has no current offers
			offerReapplyTimer.value = setTimeout(async () => {
				await cartStore.reapplyOffer(shiftStore.currentProfile);
			}, 300);
		}
	},
	{ deep: true }
);

// Watch for applied offers changes - handle when offers are added/removed
watch(
	() => cartStore.appliedOffers.length,
	() => {
		// When offers are added or removed, update the cart hash to reflect new state
		if (cartStore.invoiceItems.length > 0) {
			previousCartHash = computeCartHash();
		}
	}
);

// ============================================================================
// PERIODIC STOCK SYNC - Setup when items are loaded
// ============================================================================

// Track if periodic sync has been initialized
let periodicSyncConfigured = false;
let lastSyncWarehouse = null;
let lastSyncItemSignature = "";

// Watch for items to be loaded or changed, then configure periodic stock sync
watch(
	() => {
		const items = itemStore.allItems;
		const warehouse = shiftStore.profileWarehouse;
		const count = items.length;

		// Create signature from item codes to detect catalog changes even with same count
		const signature =
			count > 0
				? `${items[0]?.item_code || ""}-${items[Math.floor(count / 2)]?.item_code || ""}-${
						items[count - 1]?.item_code || ""
				  }`
				: "";

		return { count, warehouse, signature };
	},
	async ({ count, warehouse, signature }, oldValue) => {
		// Only proceed if we have a warehouse and items are loaded
		if (!warehouse || count === 0) return;

		const warehouseChanged = warehouse !== lastSyncWarehouse;
		const itemsChanged = signature !== lastSyncItemSignature;

		// Initial configuration when items first load
		if (!periodicSyncConfigured && count > 0) {
			log.info(`Items loaded (${count}), configuring periodic stock sync`);
			await setupPeriodicStockSync(warehouse);
			periodicSyncConfigured = true;
			lastSyncWarehouse = warehouse;
			lastSyncItemSignature = signature;
		}
		// Update configuration when warehouse changes or items change (including replacements)
		else if (periodicSyncConfigured && (warehouseChanged || itemsChanged)) {
			if (warehouseChanged) {
				log.info(
					`Warehouse changed (${lastSyncWarehouse} → ${warehouse}), updating periodic stock sync`
				);
			} else {
				log.info(
					`Items changed (catalog replacement or new items), updating periodic stock sync`
				);
			}
			await updatePeriodicStockSyncItems(warehouse);
			lastSyncWarehouse = warehouse;
			lastSyncItemSignature = signature;
		}
	}
);

onUnmounted(() => {
	clearInterval(rfidUnreadPoll);
	window.removeEventListener("resize", () => {
		uiStore.setWindowWidth(window.innerWidth);
		updateLayoutBounds();
	});
	stopResize();

	// Stop periodic stock sync on unmount
	offlineWorker.stopStockSync().catch(() => {});
});

// ============================================================================
// PERIODIC STOCK SYNC
// ============================================================================

/**
 * Setup and start periodic stock sync from worker (called when items first load)
 */
async function setupPeriodicStockSync(warehouse) {
	try {
		// Check if user has enabled stock sync in settings
		let syncEnabled = false;
		let syncIntervalMs = 60000; // Default 60 seconds

		try {
			const savedSettings = localStorage.getItem("pos_stock_sync_settings");
			if (savedSettings) {
				const parsed = JSON.parse(savedSettings);
				syncEnabled = parsed.enabled ?? false;
				syncIntervalMs = (parsed.intervalSeconds ?? 60) * 1000;
			}
		} catch (error) {
			log.error("Failed to load stock sync settings:", error);
		}

		// Get all currently loaded item codes from the item store
		const itemCodes = itemStore.allItems.map((item) => item.item_code);

		// Configure stock sync with warehouse and items
		const config = await offlineWorker.configureStockSync({
			warehouse,
			itemCodes,
			intervalMs: syncIntervalMs,
		});

		log.info("Periodic stock sync configured:", config);

		// Only start sync if user has enabled it
		if (syncEnabled) {
			const result = await offlineWorker.startStockSync();
			log.success("Periodic stock sync started:", result.status);
			isStockSyncActive.value = true;
		} else {
			log.info("Stock sync is disabled in settings (not starting)");
			isStockSyncActive.value = false;
		}

		// Listen for stock sync completion events (regardless of enabled state)
		window.addEventListener("stockSyncComplete", handleStockSyncComplete);
		window.addEventListener("stockSyncError", handleStockSyncError);

		// Poll stock sync status every 10 seconds to update the indicator
		const statusPollInterval = setInterval(async () => {
			try {
				const status = await offlineWorker.getStockSyncStatus();
				isStockSyncActive.value = status.enabled;
			} catch (error) {
				// Ignore errors
			}
		}, 10000);

		// Cleanup on unmount
		onUnmounted(() => {
			clearInterval(statusPollInterval);
		});
	} catch (error) {
		log.error("Failed to setup periodic stock sync:", error);
	}
}

/**
 * Handle stock sync completion from worker
 */
async function handleStockSyncComplete(event) {
	const { updated, total, duration } = event.detail;

	log.success(`Background stock sync: ${updated}/${total} items updated in ${duration}ms`);

	// The worker has already updated IndexedDB
	// Now we need to refresh the Pinia stock store from IndexedDB or server
	if (updated > 0) {
		// Trigger a refresh of displayed stock
		// Note: refresh() now preserves reservations internally
		try {
			await stockStore.refresh(null, shiftStore.profileWarehouse);
		} catch (err) {
			log.error("Failed to refresh stock after background sync:", err);
		}

		// Refresh cache stats to update the "Last Sync" timestamp in the tooltip
		try {
			const stats = await offlineWorker.getCacheStats();
			itemStore.cacheStats = stats;
		} catch (error) {
			log.error("Failed to refresh cache stats:", error);
		}
	}
}

/**
 * Handle stock sync errors from worker
 */
function handleStockSyncError(event) {
	const { message } = event.detail;
	log.warn("Background stock sync error:", message);
}

/**
 * Update periodic stock sync with newly loaded items
 * Called when more items are loaded dynamically (pagination, background cache)
 */
async function updatePeriodicStockSyncItems(warehouse) {
	try {
		// Get all currently loaded item codes
		const itemCodes = itemStore.allItems.map((item) => item.item_code);

		// Reconfigure worker with updated item list
		await offlineWorker.configureStockSync({
			warehouse,
			itemCodes,
			// Keep existing interval setting
		});

		log.info(`Updated periodic stock sync with ${itemCodes.length} items`);
	} catch (error) {
		log.error("Failed to update periodic stock sync items:", error);
	}
}

// Cleanup event listeners on unmount
onUnmounted(() => {
	window.removeEventListener("stockSyncComplete", handleStockSyncComplete);
	window.removeEventListener("stockSyncError", handleStockSyncError);
});

// Handlers
async function handleShiftOpened() {
	uiStore.showOpenShiftDialog = false;
	if (!shiftStore.currentProfile) return;

	cartStore.posProfile = shiftStore.profileName;
	cartStore.posOpeningShift = shiftStore.currentShift?.name;

	// Set warehouse context early (synchronous, no API call)
	if (shiftStore.profileWarehouse) {
		stockStore.setWarehouse(shiftStore.profileWarehouse);
	}

	// Mirror initPOS: fire independent operations in parallel while settings load
	const settingsPromise = posSettingsStore.loadSettings(shiftStore.profileName);

	const backgroundOps = Promise.allSettled([
		cartStore.setDefaultCustomer(),
		offlineStore.isOffline
			? offlineStore.checkOfflineCacheAvailability()
			: offlineStore.preloadDataForOffline(shiftStore.currentProfile),
		draftsStore.updateDraftsCount(),
	]);
	watchCounterData(shiftStore.profileName, cartStore.posOpeningShift);

	// Wait for settings (required for tax rules) + all background ops
	const [settingsResult] = await Promise.allSettled([settingsPromise, backgroundOps]);

	if (settingsResult.status === "rejected") {
		log.error("Failed to load POS settings:", settingsResult.reason);
		return;
	}

	// Configure session lock from settings
	configureSessionLock({
		enabled: posSettingsStore.enableSessionLock,
		timeoutMinutes: posSettingsStore.sessionLockTimeout,
	});

	// Load tax rules (depends on settings being loaded)
	await cartStore.loadTaxRules(shiftStore.profileName, posSettingsStore.settings);
	offlineStore.syncLeftoverBills();

	_initializedProfile = shiftStore.profileName;

	// Start session lock tracking now that a shift is open and POS is ready
	startActivityTracking();
	showSuccess(__("You can now start making sales"));
}

async function handleShiftClosed({ waiting = false } = {}) {
	uiStore.showCloseShiftDialog = false;
	showSuccess(
		waiting
			? __("Shift closed. The server makes the final closing entry once all offline bills are saved.")
			: __("Shift closed successfully")
	);

	// Check if logout should happen after closing shift
	if (logoutAfterClose.value) {
		logoutAfterClose.value = false;
		_initializedKey = null;
		await cleanupUserSession();
		session.logout.submit();
	} else {
		setTimeout(() => {
			uiStore.showOpenShiftDialog = true;
		}, 500);
	}
}

function rfidScanRequired(item) {
	if (rfidStore.requireScan && item?.has_serial_no) {
		showWarning(__("Place {0} on the RFID tray - tagged garments cannot be picked by hand", [item.item_name || item.item_code]));
		return true;
	}
	return false;
}

// RFID counter: an item picked by hand while some of its pieces in stock carry an RFID tag.
// Pieces picked by hand can only be the untagged ones, so their count in the cart may never pass
// the untagged stock; the first one asks the cashier to confirm the piece really has no tag.
// The server refuses such a bill too.
const rfidManualPrompt = ref(null);

/** Units of an item in the cart that were not read on the tray. */
function rfidHandPickedQty(itemCode) {
	const inCart = cartStore.invoiceItems
		.filter((line) => line.item_code === itemCode)
		.reduce((sum, line) => sum + Math.abs((Number(line.quantity) || 0) * (Number(line.conversion_factor) || 1)), 0);
	const fromTray = rfidStore.lines.filter(
		(l) => l.item_code === itemCode && !l.serial_no && rfidStore.inCart.has(rfidStore.keyOf(l))
	).length;
	return Math.max(inCart - fromTray, 0);
}

async function rfidCheck(itemCode) {
	try {
		return await rfidStore.manualAddCheck(itemCode);
	} catch (error) {
		return null; // never block a sale because the check failed; the server still checks on submit
	}
}

function rfidTooManyMessage(name, check) {
	return check.untagged
		? __("Only {0} piece(s) of {1} without an RFID tag are in stock and they are already in the cart. Put the other pieces on the RFID tray.", [check.untagged, name])
		: __("Every piece of {0} in stock has an RFID tag. Put it on the RFID tray instead of picking it by hand.", [name]);
}

/** Untagged pieces in stock plus pieces approved on this bill although their tag will not read. */
function rfidHandPickRoom(itemCode, check) {
	return (check?.untagged || 0) + (rfidStore.unread[itemCode] || 0);
}

async function rfidManualAddAllowed(item) {
	if (!rfidStore.handPickCheck || !item?.item_code) return true;
	const check = await rfidCheck(item.item_code);
	if (!check?.tagged) return true;
	const name = item.item_name || item.item_code;
	const handPicked = rfidHandPickedQty(item.item_code);
	if (handPicked + 1 > rfidHandPickRoom(item.item_code, check)) {
		if (rfidStore.unreadSale) return askRfidUnread(item.item_code, name, 1);
		showWarning(rfidTooManyMessage(name, check));
		return false;
	}
	// an approved "tag will not read" piece not yet in the cart covers this one; nothing else does
	if (handPicked < (rfidStore.unread[item.item_code] || 0)) return true;
	// Tagged and untagged pieces both in stock: ask for every piece added by hand, so a tagged piece is
	// not sold as an untagged one by habit. The server records each hand-picked piece with the bill.
	const answer = await new Promise((resolve) => {
		rfidManualPrompt.value = { item, ...check, resolve };
	});
	rfidManualPrompt.value = null;
	if (answer === "unread") return askRfidUnread(item.item_code, name, 1);
	return answer;
}

/** Before payment: quantities typed or + pressed in the cart are checked here. */
async function rfidHandPickedProblem() {
	if (!rfidStore.handPickCheck) return null;
	const codes = [...new Set(cartStore.invoiceItems.map((line) => line.item_code))];
	for (const code of codes) {
		const handPicked = rfidHandPickedQty(code);
		if (!handPicked) continue;
		const check = await rfidCheck(code);
		const room = rfidHandPickRoom(code, check);
		if (check?.tagged && handPicked > room) {
			const line = cartStore.invoiceItems.find((l) => l.item_code === code);
			const name = line?.item_name || code;
			if (rfidStore.unreadSale && (await askRfidUnread(code, name, handPicked - room))) continue;
			return rfidTooManyMessage(name, check);
		}
	}
	return null;
}

// RFID counter: the customer's piece has a tag that will not read (damaged or missing) while every
// piece of the item in stock carries a tag. With a reason (and a manager's approval when needed) it is
// sold by hand; the tag left behind is settled later by a stock count of the item.
const rfidUnreadPrompt = ref(null);
const rfidUnreadForm = ref({ reason: "", note: "", manager: "", password: "", pin: "" });
const rfidUnreadBusy = ref(false);
const rfidUnreadError = ref("");
// PIN approval: the open request, and whether the cashier switched to the approver's login instead
const rfidUnreadRequest = ref(null);
const rfidUnreadUseLogin = ref(false);
let rfidUnreadPoll = null;

const rfidUnreadMode = computed(() => {
	const mode = rfidStore.unreadApproval;
	if (mode === "pin_or_password") return rfidUnreadUseLogin.value ? "password" : "pin";
	return mode;
});

function askRfidUnread(itemCode, name, qty) {
	rfidUnreadForm.value = { reason: rfidStore.unreadReasons[0] || "", note: "", manager: "", password: "", pin: "" };
	rfidUnreadError.value = "";
	rfidUnreadRequest.value = null;
	rfidUnreadUseLogin.value = false;
	return new Promise((resolve) => {
		rfidUnreadPrompt.value = { itemCode, name, qty, resolve };
	});
}

function stopRfidUnreadPoll() {
	clearInterval(rfidUnreadPoll);
	rfidUnreadPoll = null;
}

function closeRfidUnread(ok) {
	stopRfidUnreadPoll();
	const prompt = rfidUnreadPrompt.value;
	rfidUnreadPrompt.value = null;
	rfidUnreadRequest.value = null;
	rfidUnreadForm.value.password = "";
	rfidUnreadForm.value.pin = "";
	prompt?.resolve(ok);
}

function rfidUnreadApproved(by) {
	const prompt = rfidUnreadPrompt.value;
	showSuccess(__("Approved by {0}: {1} sold without reading its tag", [by || "", prompt?.name || ""]));
	closeRfidUnread(true);
}

/** Request status from a PIN check or a poll: approved closes the dialog, anything final asks again. */
function applyRfidUnreadStatus(res) {
	if (!rfidUnreadRequest.value) return;
	rfidUnreadRequest.value = { ...rfidUnreadRequest.value, status: res.status };
	if (res.status === "Approved") return rfidUnreadApproved(res.approved_by_name || res.approved_by);
	if (res.error) rfidUnreadError.value = res.error;
	if (res.status !== "Pending") {
		stopRfidUnreadPoll();
		if (!res.error) rfidUnreadError.value = __("This request is {0}. Ask again.", [__(res.status)]);
	}
}

async function askRfidUnreadPin() {
	const prompt = rfidUnreadPrompt.value;
	if (!prompt || rfidUnreadBusy.value) return;
	const form = rfidUnreadForm.value;
	rfidUnreadBusy.value = true;
	rfidUnreadError.value = "";
	try {
		const res = await rfidStore.requestUnreadPin({
			itemCode: prompt.itemCode,
			qty: prompt.qty,
			reason: form.reason,
			note: form.note.trim(),
		});
		if (!res.request) return rfidUnreadApproved(res.approved_by); // no approval needed after all
		rfidUnreadRequest.value = res;
		form.pin = "";
		stopRfidUnreadPoll();
		rfidUnreadPoll = setInterval(async () => {
			try {
				applyRfidUnreadStatus(await rfidStore.unreadApprovalStatus(res.request));
			} catch (error) {
				/* keep waiting; the PIN still works */
			}
		}, 3000);
	} catch (error) {
		rfidUnreadError.value = parseError(error).message;
	} finally {
		rfidUnreadBusy.value = false;
	}
}

async function confirmRfidUnreadPin() {
	const req = rfidUnreadRequest.value;
	const pin = rfidUnreadForm.value.pin.replace(/\D/g, "");
	if (!req || rfidUnreadBusy.value) return;
	if (pin.length !== 6) {
		rfidUnreadError.value = __("Enter the 6 digit PIN.");
		return;
	}
	rfidUnreadBusy.value = true;
	rfidUnreadError.value = "";
	try {
		applyRfidUnreadStatus(await rfidStore.confirmUnreadPin(req.request, pin));
		rfidUnreadForm.value.pin = "";
	} catch (error) {
		rfidUnreadError.value = parseError(error).message;
	} finally {
		rfidUnreadBusy.value = false;
	}
}

function rfidUnreadPrimary() {
	if (rfidUnreadMode.value !== "pin") return approveRfidUnread();
	const status = rfidUnreadRequest.value?.status;
	return status === "Pending" ? confirmRfidUnreadPin() : askRfidUnreadPin();
}

const rfidUnreadPrimaryLabel = computed(() => {
	if (rfidUnreadMode.value !== "pin") return __("Sell without tag");
	const status = rfidUnreadRequest.value?.status;
	if (status === "Pending") return __("Confirm PIN");
	return status ? __("Ask again") : __("Ask approver for PIN");
});

const rfidUnreadValidTill = computed(() => {
	const at = rfidUnreadRequest.value?.expires_at;
	return at ? String(at).slice(11, 16) : "";
});

async function approveRfidUnread() {
	const prompt = rfidUnreadPrompt.value;
	if (!prompt || rfidUnreadBusy.value) return;
	const form = rfidUnreadForm.value;
	if (rfidUnreadMode.value === "password" && (!form.manager.trim() || !form.password)) {
		rfidUnreadError.value = __("An approver has to approve this. Enter the approver's login and password.");
		return;
	}
	rfidUnreadBusy.value = true;
	rfidUnreadError.value = "";
	try {
		const res = await rfidStore.approveUnread({
			itemCode: prompt.itemCode,
			qty: prompt.qty,
			reason: form.reason,
			note: form.note.trim(),
			manager: form.manager.trim(),
			password: form.password,
		});
		rfidUnreadApproved(res.approved_by);
	} catch (error) {
		rfidUnreadError.value = parseError(error).message;
		form.password = "";
	} finally {
		rfidUnreadBusy.value = false;
	}
}

function answerRfidManualPrompt(ok) {
	rfidManualPrompt.value?.resolve(ok);
}

async function handleItemSelected(item, autoAdd = false) {
	if (rfidScanRequired(item)) return;
	if (!item.scanned_serial_no && !(await rfidManualAddAllowed(item))) return;
	// A scanned serial label is one physical unit: add it directly, no serial dialog.
	// Scanning the same label again merges into the line and keeps qty unchanged.
	if (item.scanned_serial_no) {
		const inCart = cartStore.invoiceItems.some(
			(line) =>
				line.item_code === item.item_code &&
				(line.serial_no || "").split("\n").includes(item.scanned_serial_no)
		);
		if (inCart) {
			showWarning(__("Serial No {0} is already in the cart", [item.scanned_serial_no]));
			return;
		}
		try {
			cartStore.addItem(
				{ ...item, serial_no: item.scanned_serial_no, quantity: 1 },
				1,
				false,
				shiftStore.currentProfile
			);
		} catch (error) {
			uiStore.showError(__("Cannot add item"), error.message, __("Item: {0}", [item.item_code]));
		}
		return;
	}
	// Auto-add mode
	if (autoAdd) {
		try {
			// Check if item has resolved barcode data (weighted/priced)
			if (item.resolved_qty && item.resolved_barcode_type) {
				// Get the unit price for the resolved UOM from uom_prices, or fall back to item rate
				const resolvedUom = item.resolved_uom || item.uom;
				const unitRate = item.uom_prices?.[resolvedUom] || item.rate;

				const resolvedItem = {
					...item,
					uom: resolvedUom,
					rate: unitRate,
					price_list_rate: unitRate,
					is_resolved_barcode: true, // Mark as readonly
				};
				cartStore.addItem(
					resolvedItem,
					item.resolved_qty,
					true,
					shiftStore.currentProfile
				);
			} else {
				cartStore.addItem(item, 1, true, shiftStore.currentProfile);
			}
		} catch (error) {
			uiStore.showError(
				__("Insufficient Stock"),
				error.message,
				__("Item: {0}", [item.item_code])
			);
		}
		return;
	}

	// Early out-of-stock guard — prevent opening dialogs for zero-stock items
	// Full qty validation happens in cartStore.addItem()
	if (
		!item.has_variants &&
		settingsStore.shouldEnforceStockValidation() &&
		shouldValidateItemStock(item)
	) {
		const actualQty = item.actual_qty ?? item.stock_qty ?? 0;
		if (actualQty <= 0) {
			uiStore.showError(
				__("Insufficient Stock"),
				__('"{0}" is out of stock in warehouse "{1}".', [
					item.item_name,
					item.warehouse || shiftStore.profileWarehouse,
				]),
				__("Item: {0}", [item.item_code])
			);
			return;
		}
	}

	// Check for variants
	if (item.has_variants) {
		cartStore.setPendingItem(item, 1, "variant");
		uiStore.showItemSelectionDialog = true;
		return;
	}

	// Check for UOMs
	if (item.item_uoms && item.item_uoms.length > 0) {
		cartStore.setPendingItem(item, 1, "uom");
		uiStore.showItemSelectionDialog = true;
		return;
	}

	// Check for batch/serial
	if (item.has_batch_no || item.has_serial_no) {
		cartStore.setPendingItem(item, 1);
		uiStore.showBatchSerialDialog = true;
		return;
	}

	// Add to cart
	try {
		cartStore.addItem(item, 1, false, shiftStore.currentProfile);
	} catch (error) {
		uiStore.showError(
			__("Insufficient Stock"),
			error.message,
			__("Item: {0}", [item.item_code])
		);
	}
}

async function handleEditItem(updatedItem) {
	await cartStore.updateItemDetails(updatedItem.item_code, updatedItem);
}

function handleAdditionalDiscountUpdate(discountAmount) {
	// Round Up Payable: the field holds the bill's whole discount; the cashier's figure is kept
	// as it is and offers / coupons stay on their own value underneath.
	if (posSettingsStore.roundUpPayable) {
		cartStore.setManualBillDiscount(discountAmount);
		return;
	}

	// The cashier's figure is the whole bill discount now (replaces an offer's)
	cartStore.setAdditionalDiscount(discountAmount);
}

function handleCustomerSelected(selectedCustomer) {
	if (selectedCustomer) {
		cartStore.setCustomer(selectedCustomer);
		uiStore.showCustomerDialog = false;
		showSuccess(__("{0} selected", [selectedCustomer.customer_name]));

		if (pendingPaymentAfterCustomer.value) {
			pendingPaymentAfterCustomer.value = false;
			uiStore.showPaymentDialog = true;
		}
	} else {
		cartStore.setCustomer(null);
	}
}

function handleCreateCustomer(searchValue) {
	editCustomer.value = null; // Clear edit mode
	uiStore.setInitialCustomerName(searchValue || "");
	uiStore.showCreateCustomerDialog = true;
}

function handleEditCustomer(customer) {
	editCustomer.value = customer; // Set customer for edit mode
	uiStore.setInitialCustomerName("");
	uiStore.showCreateCustomerDialog = true;
}

async function handleProceedToPayment() {
	if (cartStore.isEmpty) {
		showWarning(__("Please add items to cart before proceeding to payment"));
		return;
	}
	if (rfidStore.enabled && offlineStore.isOffline && !rfidStore.offlineReady) {
		showWarning(__("This RFID counter has no saved tag list yet, so it cannot bill offline. Connect once to download it."));
		return;
	}
	if (offlineStore.isOffline && cartStore.targetDoctype === "Sales Order") {
		showWarning(__("A Sales Order needs a connection. Connect, or switch to Sales Invoice."));
		return;
	}
	// A customer added offline: online, the bill needs the real customer
	const cartCustomerName = cartStore.customer?.name || cartStore.customer;
	if (!offlineStore.isOffline && isOfflineCustomer(cartCustomerName)) {
		const real = await resolveOfflineCustomer(cartCustomerName);
		if (!real) {
			showWarning(__("The customer added offline could not be saved yet. Try again in a moment."));
			return;
		}
		await cartStore.setCustomer({ ...(cartStore.customer || {}), ...real });
	}
	if (rfidStore.blocked) {
		showWarning(__("A set on the tray is incomplete. Read the missing pieces or remove it."));
		return;
	}
	const handPickedProblem = await rfidHandPickedProblem();
	if (handPickedProblem) {
		showWarning(handPickedProblem);
		return;
	}

	const customerValue = cartStore.customer?.name || cartStore.customer;
	if (!customerValue && !shiftStore.profileCustomer) {
		showWarning(__("Please select a customer before proceeding"));
		uiStore.showCustomerDialog = true;
		pendingPaymentAfterCustomer.value = true;
		return;
	}

	uiStore.showPaymentDialog = true;
}

async function handleDeleteFailedInvoice() {
	if (!uiStore.errorRetryActionData?.failedInvoiceId) return;

	const invoiceId = uiStore.errorRetryActionData.failedInvoiceId;
	uiStore.clearError();

	try {
		await offlineStore.deleteOfflineInvoice(invoiceId);
	} catch (error) {
		// Error is handled in the store
	}
}

async function handleErrorRetry() {
	uiStore.clearError();
	if (uiStore.errorRetryAction === "payment") {
		setTimeout(() => {
			uiStore.showPaymentDialog = true;
		}, 300);
	} else if (uiStore.errorRetryAction === "sync") {
		await offlineStore.loadPendingInvoices();
		setTimeout(() => {
			handleSyncClick();
		}, 300);
	}
}

async function handlePaymentCompleted(paymentData) {
	// Browser print: open the window now, while still inside the cashier's click.
	// Opened after saving the bill (can take over 5 s) the browser blocks it.
	let printWindow = null;
	try {
		const customerValue = cartStore.customer?.name || cartStore.customer;
		if (!customerValue && !shiftStore.profileCustomer) {
			showWarning(__("Please select a customer before proceeding"));
			uiStore.showPaymentDialog = false;
			uiStore.showCustomerDialog = true;
			return;
		}
		if (
			shiftStore.autoPrintEnabled &&
			!posSettingsStore.silentPrint &&
			cartStore.targetDoctype !== "Sales Order"
		) {
			printWindow = openPrintWindow();
		}

		cartStore.payments = [];
		if (paymentData.payments && Array.isArray(paymentData.payments)) {
			paymentData.payments.forEach((p) => {
				cartStore.payments.push({
					...p,
					mode_of_payment: p.mode_of_payment,
					amount: p.amount,
					type: p.type,
				});
			});
		}

		// Store sales team data if provided
		if (paymentData.sales_team && Array.isArray(paymentData.sales_team)) {
			cartStore.salesTeam = paymentData.sales_team;
		} else {
			cartStore.salesTeam = [];
		}

		// Set delivery date for Sales Orders
		if (paymentData.delivery_date) {
			cartStore.setDeliveryDate(paymentData.delivery_date);
		}

		// Set write-off amount if provided
		if (paymentData.write_off_amount && paymentData.write_off_amount > 0) {
			cartStore.setWriteOffAmount(paymentData.write_off_amount);
		}

		// The queued bill being edited, unless the cart was emptied or replaced since
		const editing =
			editingOfflineContext?.originalOfflineId === cartStore.checkoutId() ? editingOfflineContext : null;

		// Delete draft if it exists (since we're submitting/saving invoice)
		const draftIdToDelete = cartStore.currentDraftId;

		if (offlineStore.isOffline) {
			// Same split as the online flow: customer credit and exchange are not payment rows
			const { invoicePayments, redeemedCustomerCredit, customerCreditDict } =
				cartStore.buildCustomerCreditPayload(JSON.parse(JSON.stringify(cartStore.payments)));
			const offlineCustomer = await offlineCustomerDetails(customerValue);
			if (isOfflineCustomer(customerValue) && !offlineCustomer) {
				showWarning(__("The customer added offline is missing on this counter. Pick the customer again."));
				uiStore.showPaymentDialog = false;
				closePrintWindow(printWindow);
				return;
			}
			const dueOnAccount =
				(cartStore.grandTotal || 0) -
				invoicePayments.reduce((sum, p) => sum + (Number(p.amount) || 0), 0) -
				(redeemedCustomerCredit || 0) -
				(paymentData.write_off_amount || 0) -
				(cartStore.exchange?.total || 0);
			const limitProblem = await offlineCreditLimitProblem(
				cartStore.posProfile,
				customerValue,
				dueOnAccount
			);
			if (limitProblem) {
				showWarning(limitProblem);
				closePrintWindow(printWindow);
				return;
			}
			const exchangeData =
				cartStore.exchange?.items?.length
					? {
							items: JSON.parse(JSON.stringify(cartStore.exchange.items)),
							reason: cartStore.exchange.reason,
							refund_mode: cartStore.exchange.refund_mode || null,
							keep_credit: cartStore.exchange.keep_credit ? 1 : 0,
					  }
					: null;
			const rfidOffline = rfidStore.offlineExtras();
			// Use the same item transformation as online flow for consistency
			// This ensures rate, discount_percentage, discount_amount, and pricing_rules
			// are all correctly formatted for ERPNext
			const preparedItems = cartStore.formatItemsForSubmission(cartStore.invoiceItems);

			const tryId = cartStore.beginCheckout();
			const invoiceData = {
				offline_id: tryId.offline_id,
				cart_changed: tryId.cart_changed,
				pos_profile: cartStore.posProfile,
				posa_pos_opening_shift: cartStore.posOpeningShift,
				company: shiftStore.profileCompany,
				customer: customerValue || shiftStore.profileCustomer,
				items: preparedItems,
				payments: invoicePayments,
				...(redeemedCustomerCredit > 0
					? {
							redeemed_customer_credit: redeemedCustomerCredit,
							customer_credit_dict: customerCreditDict,
					  }
					: {}),
				...(exchangeData ? { exchange: exchangeData } : {}),
				...(offlineCustomer ? { offline_customer: offlineCustomer } : {}),
				sales_team: JSON.parse(JSON.stringify(cartStore.salesTeam || [])),
				grand_total: cartStore.grandTotal,
				total_tax: cartStore.totalTax,
				total_discount: cartStore.totalDiscount,
				// Round Up Payable: lines go at full price, the discount on the bill
				...(cartStore.roundPayableActive ? cartStore.billDiscountFields() : {}),
				write_off_amount: paymentData.write_off_amount || 0,
				change_amount: paymentData.change_amount || 0,
				is_credit_sale: paymentData.is_credit_sale ? 1 : 0,
				receivable_account: paymentData.receivable_account || null,
				edited_from: editing?.originalOfflineId || null,
				// RFID counter: the codes read, turned into a basket when the bill syncs
				...rfidOffline,
			};

			// Save to the offline queue first so we can use the worker's
			// canonical pos_offline_<uuid> id as the cache key — keeping
			// IndexedDB and sessionStorage aligned on a single identifier.
			const saveResult = await offlineStore.saveInvoiceOffline(invoiceData);
			const offlineReceiptName =
				saveResult?.offline_id || invoiceData.offline_id || `pos_offline_${Date.now()}`;

			// From here the queue looks after it. An edited bill took the place of its own queue row.
			removeUnconfirmed(tryId.offline_id);
			editingOfflineContext = null;

			const paidAmount = paymentData.paid_amount ?? cartStore.grandTotal ?? 0;
			const grandTotal = cartStore.grandTotal || 0;
			const customerLabel =
				cartStore.customer?.customer_name ||
				cartStore.customer?.name ||
				customerValue ||
				shiftStore.profileCustomer;

			const offlinePrintDoc = {
				name: offlineReceiptName,
				doctype: "Sales Invoice",
				is_offline: true,
				pos_profile: cartStore.posProfile,
				posting_date: new Date().toISOString().slice(0, 10),
				company: shiftStore.profileCompany || undefined,
				customer_name: customerLabel,
				items: preparedItems.map((item) => ({
					...item,
					quantity: item.qty ?? item.quantity,
				})),
				grand_total: grandTotal,
				total_taxes_and_charges: cartStore.totalTax,
				// Round Up Payable: lines are at full price, so the receipt needs the bill's discount
				...(invoiceData.apply_discount_on ? { discount_amount: invoiceData.discount_amount } : {}),
				payments: invoiceData.payments,
				paid_amount: paidAmount,
				change_amount: paymentData.change_amount || 0,
				outstanding_amount: Math.max(0, grandTotal - paidAmount),
				status: Math.max(0, grandTotal - paidAmount) < 0.01 ? "Paid" : "Unpaid",
				docstatus: 0,
			};
			uiStore.setLastOfflinePrintDoc(offlinePrintDoc);
			cacheOfflineReceiptPayload(offlineReceiptName, offlinePrintDoc);
			uiStore.showPaymentDialog = false;
			// Before the cart is cleared, so the tray does not take the sold pieces off one by one
			rfidStore.finishOfflineSale(rfidOffline);
			cartStore.clearCart();
			// Reset cart hash after successful payment
			previousCartHash = "";

			// Delete draft after successful save
			if (draftIdToDelete) {
				draftsStore.deleteDraft(draftIdToDelete);
			}

			if (shiftStore.autoPrintEnabled || posSettingsStore.silentPrint) {
				try {
					const usedWindow = printWindow;
					printWindow = null;
					await handlePrintInvoice(
						{ name: offlineReceiptName },
						{ printWindow: usedWindow, throwOnError: true }
					);
					showSuccess(
						__(
							"Invoice {0} saved offline and sent to printer — will sync when online",
							[offlineReceiptName]
						)
					);
				} catch (error) {
					log.error("Offline auto-print error:", error);
					uiStore.showSuccess(offlineReceiptName, grandTotal, paymentData.paid_amount);
					showWarning(
						__(
							"Invoice {0} saved offline but print failed — open Print from the success dialog",
							[offlineReceiptName]
						)
					);
				}
			} else {
				uiStore.showSuccess(offlineReceiptName, grandTotal, paymentData.paid_amount);
				showSuccess(__("Invoice saved offline. Will sync when online"));
			}
		} else {
			// Get item codes from cart before clearing
			const soldItemCodes = cartStore.invoiceItems.map((item) => item.item_code);

			const result = await cartStore.submitInvoice({
				isCreditSale: Boolean(paymentData.is_credit_sale),
				receivableAccount: paymentData.receivable_account || null,
			});

			if (result) {
				uiStore.clearLastOfflinePrintDoc();

				// If this online checkout originated from editing a still-queued
				// offline invoice, mark the original row as superseded so the
				// background sync doesn't push it as a duplicate. We pass the
				// server invoice name as replaced_by for audit trail.
				if (editing) {
					const serverName = result.name || result.message?.name || null;
					try {
						await offlineWorker.supersedeOfflineInvoice(
							editing.originalQueueId,
							serverName
						);
					} catch (err) {
						log.error(
							"Failed to supersede edited offline invoice after online submit:",
							err
						);
					}
					editingOfflineContext = null;
					// Refresh pending count so the OfflineInvoicesDialog badge updates.
					await offlineStore.updatePendingCount();
				}

				const invoiceName = result.name || result.message?.name || __("Unknown");
				const exchangeReturn = result.exchange_return || result.message?.exchange_return;
				if (exchangeReturn?.give_back > 0) {
					showWarning(
						__("Give {0} back to the customer (return {1})", [
							formatCurrency(exchangeReturn.give_back),
							exchangeReturn.name,
						]),
						__("Exchange")
					);
				}
				const invoiceTotal = result.grand_total || result.total || 0;
				const paidAmount = paymentData.paid_amount || invoiceTotal;

				uiStore.showPaymentDialog = false;
				rfidStore.reset();
				cartStore.clearCart();
				// Reset cart hash after successful payment
				previousCartHash = "";

				// Delete draft after successful submission
				if (draftIdToDelete) {
					draftsStore.deleteDraft(draftIdToDelete);
				}

				// Refresh stock - Direct API (50-200ms), no Socket.IO lag!
				await stockStore.refresh(soldItemCodes, shiftStore.profileWarehouse);

				// Refresh invoice history cache in background (non-blocking)
				loadInvoiceHistoryData().catch((err) =>
					log.debug("Background invoice cache refresh failed:", err)
				);

				if (shiftStore.autoPrintEnabled || posSettingsStore.silentPrint) {
					try {
						const usedWindow = printWindow;
						printWindow = null;
						await handlePrintInvoice(
							{ name: invoiceName },
							{ printWindow: usedWindow, throwOnError: true }
						);
						showSuccess(__("Invoice {0} created and sent to printer", [invoiceName]));
					} catch (error) {
						log.error("Auto-print error:", error);
						// Keep the Print button at hand
						uiStore.showSuccess(invoiceName, invoiceTotal, paidAmount);
						showWarning(
							__("Invoice {0} created but print failed — press Print Invoice", [invoiceName])
						);
					}
				} else {
					uiStore.showSuccess(invoiceName, invoiceTotal, paidAmount);
					showSuccess(__("Invoice {0} created successfully", [invoiceName]));
				}
			}
		}
	} catch (error) {
		log.error("Error submitting invoice:", error);
		uiStore.showPaymentDialog = false;

		const errorContext = parseError(error);
		if (isConnectionError(error)) {
			errorContext.type = "warning";
			errorContext.title = __("Connection lost while saving the bill");
			errorContext.message = __(
				"The server did not answer, so this bill may or may not be saved. Pay it again as usual: it will not be made twice."
			);
			errorContext.retryable = true;
			confirmUnansweredSoon();
		}
		uiStore.showError(
			errorContext.title || __("Error"),
			errorContext.message || __("An unexpected error occurred"),
			errorContext.technicalDetails || null,
			errorContext.retryable ? "payment" : null
		);

		if (errorContext.type === "error") {
			showError(errorContext.message);
		} else if (errorContext.type === "warning") {
			showWarning(errorContext.message);
		} else {
			showWarning(errorContext.message);
		}
	} finally {
		closePrintWindow(printWindow);
	}
}

/**
 * Bills sent online whose answer never came: ask the server whether it saved them. One still on
 * screen is finished as a normal sale; any other is pointed out, as it may have been billed again.
 */
let confirmingUnanswered = false;
async function confirmUnansweredBills() {
	if (confirmingUnanswered || offlineStore.isOffline) return;
	confirmingUnanswered = true;
	try {
		for (const bill of unconfirmedBills()) {
			if (cartStore.isSubmitting) return; // being paid again right now: that settles it
			let saved;
			try {
				saved = await call("pos_next.api.invoices.check_offline_invoice_synced", {
					offline_id: bill.id,
				});
			} catch {
				return; // still no connection
			}
			if (!saved?.synced) {
				// Give a slow server time to finish before taking it as not saved
				if (Date.now() - bill.at > 5 * 60 * 1000) removeUnconfirmed(bill.id);
				continue;
			}
			removeUnconfirmed(bill.id);
			if (cartStore.isCheckoutOnScreen(bill.id)) {
				const draftId = cartStore.currentDraftId;
				uiStore.clearError();
				uiStore.showPaymentDialog = false;
				rfidStore.reset();
				cartStore.clearCart();
				previousCartHash = "";
				if (draftId) draftsStore.deleteDraft(draftId);
				uiStore.showSuccess(saved.sales_invoice, bill.total, bill.total);
			} else {
				uiStore.showError(
					__("Bill saved before the connection dropped"),
					__("{0} ({1}) is on the server. If you billed the same sale again, cancel one of the two.", [
						saved.sales_invoice,
						formatCurrency(bill.total),
					])
				);
			}
		}
	} finally {
		confirmingUnanswered = false;
	}
}

let unansweredTimer = null;
function confirmUnansweredSoon() {
	clearTimeout(unansweredTimer);
	unansweredTimer = setTimeout(async () => {
		await confirmUnansweredBills();
		if (unconfirmedBills().length) confirmUnansweredSoon();
	}, 15000);
}
watch(
	() => offlineStore.isOffline,
	(offline) => {
		if (!offline) confirmUnansweredBills();
	}
);
if (unconfirmedBills().length) confirmUnansweredSoon(); // left from before a reload
onUnmounted(() => clearTimeout(unansweredTimer));

function handleClearCart() {
	if (cartStore.isEmpty) return;
	uiStore.showClearCartDialog = true;
}

function confirmClearCart() {
	rfidStore.clearBasket();
	cartStore.clearCart();
	// Reset cart hash when cart is cleared
	previousCartHash = "";
	editingOfflineContext = null;
	uiStore.showClearCartDialog = false;
	showSuccess(__("All items removed from cart"));
}

async function handleOptionSelected(option) {
	if (!cartStore.pendingItem) return;

	try {
		if (option.type === "variant") {
			const variant = option.data;

			// Early out-of-stock guard for variants
			// Full qty validation happens in cartStore.addItem()
			if (settingsStore.shouldEnforceStockValidation() && shouldValidateItemStock(variant)) {
				const actualQty = variant.actual_qty ?? 0;
				if (actualQty <= 0) {
					uiStore.showError(
						__("Insufficient Stock"),
						__('"{0}" is out of stock in warehouse "{1}".', [
							variant.item_name,
							variant.warehouse || shiftStore.profileWarehouse,
						]),
						__("Item: {0}", [variant.item_code])
					);
					return;
				}
			}

			if (variant.item_uoms && variant.item_uoms.length > 0) {
				cartStore.setPendingItem(variant, cartStore.pendingItemQty, "uom");
				return;
			}

			if (variant.has_batch_no || variant.has_serial_no) {
				cartStore.setPendingItem(variant, cartStore.pendingItemQty);
				uiStore.showItemSelectionDialog = false;
				uiStore.showBatchSerialDialog = true;
			} else {
				try {
					cartStore.addItem(
						variant,
						cartStore.pendingItemQty,
						false,
						shiftStore.currentProfile
					);
					uiStore.showItemSelectionDialog = false;
					cartStore.clearPendingItem();
					showSuccess(__("{0} added to cart", [variant.item_name]));
				} catch (error) {
					showError(error.message);
				}
			}
		} else if (option.type === "uom") {
			const qty = option.quantity || cartStore.pendingItemQty;
			const pricing = await cartStore.resolveUomPricing(
				cartStore.pendingItem,
				option.uom,
				option.conversion_factor,
				qty
			);

			const itemToAdd = {
				...cartStore.pendingItem,
				uom: option.uom,
				conversion_factor: option.conversion_factor,
				rate: pricing.rate,
				price_list_rate: pricing.price_list_rate,
			};

			if (itemToAdd.has_batch_no || itemToAdd.has_serial_no) {
				cartStore.setPendingItem(itemToAdd, qty);
				uiStore.showItemSelectionDialog = false;
				uiStore.showBatchSerialDialog = true;
			} else {
				try {
					cartStore.addItem(itemToAdd, qty, false, shiftStore.currentProfile);
					uiStore.showItemSelectionDialog = false;
					cartStore.clearPendingItem();
					showSuccess(__("{0} ({1}) added to cart", [itemToAdd.item_name, option.uom]));
				} catch (error) {
					showError(error.message);
				}
			}
		}
	} catch (error) {
		log.error("Error handling option selection:", error);
		showError(__("Failed to process selection. Please try again."));
	}
}

/**
 * Offline bills belong to this shift: closing it before they reach the server leaves them out of
 * the closing totals. Sends them first; any that still cannot go keep the shift open.
 */
async function offlineBillsBlockClosing() {
	const left = await offlineStore.handOverBills();
	if (!left) return false;

	showWarning(
		offlineStore.isOffline
			? __("{0} offline bill(s) are not on the server yet. Connect to the internet before closing the shift.", [left])
			: __("{0} offline bill(s) could not be sent. Sort them out in Offline Invoices before closing the shift.", [left])
	);
	await offlineStore.loadPendingInvoices();
	uiStore.showOfflineInvoicesDialog = true;
	return true;
}

async function handleCloseShift() {
	if (!canAccessShiftActions.value) {
		return;
	}
	if (await offlineBillsBlockClosing()) return;

	uiStore.showCloseShiftDialog = true;
}

function openDraftDialog() {
	if (!canAccessShiftActions.value) {
		return;
	}

	uiStore.showDraftDialog = true;
}

function openHistoryDialog() {
	if (!canAccessShiftActions.value) {
		return;
	}

	uiStore.showHistoryDialog = true;
}

function openReturnDialog() {
	if (!canAccessShiftActions.value) {
		return;
	}

	uiStore.showReturnDialog = true;
}

function switchToDesk() {
	if (!canAccessShiftActions.value || !canSwitchToDesk.value || typeof window === "undefined") {
		return;
	}

	window.location.assign("/app");
}

function formatCurrency(amount) {
	return Number.parseFloat(amount || 0).toFixed(2);
}

async function confirmLogout() {
	logoutAfterClose.value = false;
	_initializedKey = null;
	await cleanupUserSession();
	session.logout.submit();
}

async function logoutWithCloseShift() {
	uiStore.showLogoutDialog = false;
	if (await offlineBillsBlockClosing()) return;

	// Open close shift dialog and remember to logout after closing
	logoutAfterClose.value = true;
	uiStore.showCloseShiftDialog = true;
}

/**
 * Hold the cart as a draft. On an RFID counter the bill's basket is held too (or, when the server
 * cannot hold one, its tags are kept in the draft), so resuming does not ask for the tags again.
 * Returns the saved draft, or null when nothing was held (the cart is left as it was).
 */
async function holdCart() {
	const rfid = rfidStore.holdState();
	if (rfid && offlineStore.isOffline && !rfidStore.local) {
		showWarning(__("RFID counter needs a connection to hold this bill"));
		return null;
	}
	try {
		await rfidStore.hold(rfid);
	} catch (error) {
		showError(parseError(error).message || __("Could not hold the RFID basket. Try again."));
		return null;
	}
	const savedDraft = await draftsStore.saveDraftInvoice(
		cartStore.invoiceItems,
		cartStore.customer,
		cartStore.posProfile,
		cartStore.appliedOffers,
		cartStore.currentDraftId,
		rfid,
		cartStore.declinedOffers,
		cartStore.checkoutState()
	);
	if (!savedDraft) {
		await rfidStore.undoHold(rfid).catch((error) => log.error("Could not undo RFID hold", error));
		return null;
	}
	// Forgets the held units before the cart is cleared, so the tray does not take them off their basket.
	await rfidStore.finishHold(rfid).catch((error) => log.error("Could not start next RFID basket", error));
	return savedDraft;
}

async function handleSaveDraft() {
	const savedDraft = await holdCart();
	if (savedDraft) {
		cartStore.clearCart();
		// Reset cart hash when cart is saved as draft and cleared
		previousCartHash = "";
	}
}

async function handleLoadDraft(draft) {
	try {
		// If current cart has items, save it as draft before loading new one
		if (!cartStore.isEmpty) {
			const saved = await holdCart();

			if (!saved) {
				showError(
					__(
						"Failed to save current cart. Draft loading cancelled to prevent data loss."
					)
				);
				return;
			}
			// No need to clear here as we're about to overwrite cart contents
		}

		const draftData = await draftsStore.loadDraft(draft);
		cartStore.setManualBillDiscount(null); // a discount typed on the bill on screen is not this bill's
		cartStore.declinedOffers = draftData.declined_offers; // before offers are processed again
		cartStore.invoiceItems = draftData.items;
		cartStore.setCustomer(draftData.customer);
		cartStore.currentDraftId = draft.draft_id; // Set current draft ID
		cartStore.restoreCheckout(draftData.checkout);

		// Rebuild incremental cache to recalculate totals
		cartStore.rebuildIncrementalCache();

		// RFID counter: bring the held bill's tray back, after its items are in the cart
		if (draftData.rfid) await restoreRfidTray(draftData.rfid);

		// Restore applied offers if they were saved
		if (draftData.applied_offers && draftData.applied_offers.length > 0) {
			cartStore.appliedOffers = draftData.applied_offers;
			// Trigger offer reapplication to ensure they apply to all items
			await cartStore.reapplyOffer(shiftStore.currentProfile);
		}

		// Initialize cart hash for the loaded cart so watchers work correctly
		previousCartHash = computeCartHash();

		uiStore.showDraftDialog = false;
	} catch (error) {
		log.error("Error loading draft:", error);
	}
}

async function restoreRfidTray(state) {
	try {
		const { missing, events } = await rfidStore.restore(state);
		const problem = events.find((e) => e.level === "error");
		if (missing) {
			showWarning(
				__("{0} piece(s) of this bill could not be put back on the RFID tray. Read them on the tray again.", [missing])
					+ (problem ? " " + problem.message : "")
			);
		}
	} catch (error) {
		log.error("Could not restore the RFID tray of a held bill", error);
		showWarning(__("The RFID tray of this bill could not be restored. Read its pieces on the tray again."));
	}
}

// Exchange extra can stay with the shop as credit, only for a named customer:
// credit on the walk-in customer could be used by anyone.
const exchangeCanKeepCredit = computed(() => {
	const name = cartStore.customer?.name || cartStore.customer;
	return Boolean(name) && name !== shiftStore.profileCustomer;
});

function setExchangeKeepCredit(value) {
	if (cartStore.exchange) cartStore.exchange.keep_credit = Boolean(value);
}

// Exchange: clothes came back without a bill; the customer now picks other clothes.
// They are returned together with this sale when it is paid.
async function handleExchangeStarted(exchange) {
	const defaultCustomer = shiftStore.profileCustomer;
	const name = exchange.customer?.name;
	if (name && name !== defaultCustomer) {
		await cartStore.setCustomer(exchange.customer);
	}
	cartStore.exchange = exchange;
	showSuccess(
		__("Exchange of {0} started. Add the new clothes and checkout.", [formatCurrency(exchange.total)])
	);
}

function cancelExchange() {
	cartStore.exchange = null;
}

const showEditExchange = ref(false);

async function handleExchangeEdited(exchange) {
	const defaultCustomer = shiftStore.profileCustomer;
	const name = exchange.customer?.name;
	const current = cartStore.customer?.name || cartStore.customer;
	if (name && name !== defaultCustomer && name !== current) {
		await cartStore.setCustomer(exchange.customer);
	}
	cartStore.exchange = exchange;
	showSuccess(__("Exchange updated"));
}

// ---------------------------------------------------------------- goods on approval (RFID counter)
const showApprovalGive = ref(false);
const showApprovals = ref(false);
const approvalItems = ref([]);

async function handleGiveApproval() {
	if (cartStore.isEmpty) return;
	if (offlineStore.isOffline) {
		showWarning(__("Giving goods on approval needs a connection"));
		return;
	}
	if (cartStore.exchange) {
		showWarning(__("Finish or cancel the exchange first."));
		return;
	}
	if (rfidStore.blocked) {
		showWarning(__("A set on the tray is incomplete. Read the missing pieces or remove it."));
		return;
	}
	const handPickedProblem = await rfidHandPickedProblem();
	if (handPickedProblem) {
		showWarning(handPickedProblem);
		return;
	}
	const customer = cartStore.customer?.name || cartStore.customer;
	if (!customer || customer === shiftStore.profileCustomer) {
		// the customer is chosen in the cart, before Approval
		uiStore.showPaymentDialog = false;
		showWarning(__("Select the customer in the cart first, then press Approval again."));
		return;
	}
	uiStore.showPaymentDialog = false;
	approvalItems.value = cartStore.formatItemsForSubmission(cartStore.invoiceItems);
	showApprovalGive.value = true;
}

function printApprovalDoc({ doctype, name, format }, printWindow = null) {
	const params = new URLSearchParams({ doctype, name, no_letterhead: 1, trigger_print: 1, _t: Date.now() });
	if (format) params.append("format", format);
	const url = `/printview?${params}`;
	if (printWindow && !printWindow.closed) {
		printWindow.location.href = url;
		return;
	}
	if (!window.open(url, "_blank", "width=800,height=600")) {
		showWarning(__("Allow pop-ups for this site to print {0}", [name]));
	}
}

async function handleApprovalGiven(res, printWindow = null) {
	const itemCodes = [...new Set(cartStore.invoiceItems.map((item) => item.item_code))];
	showSuccess(__("{0} given on approval. Settle it from Approvals when the customer comes back.", [res.name]));
	rfidStore.reset();
	cartStore.clearCart();
	previousCartHash = "";
	printApprovalDoc({ doctype: "Delivery Note", name: res.name, format: res.print_format }, printWindow);
	await stockStore.refresh(itemCodes, shiftStore.profileWarehouse).catch(() => {});
}

async function handleApprovalSettled(res, printWindow = null) {
	if (res.sales_invoice) {
		printInvoiceByName(res.sales_invoice, null, null, printWindow).catch((error) => log.error("Could not print approval bill", error));
		loadInvoiceHistoryData().catch(() => {});
	}
	if (res.item_codes?.length)
		await stockStore.refresh(res.item_codes, shiftStore.profileWarehouse).catch(() => {});
}

function handleReturnCreated(returnInvoice) {
	// Success message is already shown by ReturnInvoiceDialog
	log.debug("Return invoice created:", returnInvoice.name);
}

function handleDiscountApplied(discount) {
	cartStore.applyDiscountToCart(discount);
	uiStore.showCouponDialog = false;
}

function handleDiscountRemoved() {
	cartStore.removeDiscountFromCart();
}

async function handleApplyOffer(offer) {
	const success = await cartStore.applyOffer(
		offer,
		shiftStore.currentProfile,
		offersDialogRef.value
	);
	if (success) {
		uiStore.showOffersDialog = false;
	}
}

function handleBatchSerialSelected(batchSerial) {
	if (cartStore.pendingItem && rfidScanRequired(cartStore.pendingItem)) {
		cartStore.clearPendingItem();
		return;
	}
	if (cartStore.pendingItem) {
		// Use quantity from batchSerial if provided (for multiple serial numbers), otherwise use pendingItemQty
		const qty = batchSerial.quantity || cartStore.pendingItemQty;
		const itemToAdd = {
			...cartStore.pendingItem,
			quantity: qty,
			...batchSerial,
		};
		try {
			cartStore.addItem(itemToAdd, qty, false, shiftStore.currentProfile);
			cartStore.clearPendingItem();
		} catch (error) {
			showError(error.message);
		}
	}
}

async function handleCustomerCreated(newCustomer) {
	cartStore.setCustomer(newCustomer);
	uiStore.showCreateCustomerDialog = false;
	editCustomer.value = null; // Clear edit mode

	// Add new customer to IndexedDB cache for instant search availability
	await customerSearchStore.addCustomerToCache(newCustomer);

	showSuccess(__("{0} created and selected", [newCustomer.customer_name]));
}

async function handleCustomerUpdated(updatedCustomer) {
	cartStore.setCustomer(updatedCustomer);
	uiStore.showCreateCustomerDialog = false;
	editCustomer.value = null; // Clear edit mode

	// Update customer in IndexedDB cache for instant search availability
	await customerSearchStore.addCustomerToCache(updatedCustomer);

	showSuccess(__("{0} updated", [updatedCustomer.customer_name]));
}

async function handleRefresh() {
	try {
		log.info("Manual refresh initiated (items, customers, stock)");

		// Refresh items, customers, and stock in parallel
		await Promise.all([
			// Refresh items from server (force server fetch)
			itemStore.loadAllItems(shiftStore.profileName, true),
			// Refresh customers from server (force reload)
			customerSearchStore.loadAllCustomers(shiftStore.profileName, true),
			// Refresh stock from server (preserves reservations internally)
			stockStore.refresh(null, shiftStore.profileWarehouse),
		]);

		// Refresh cache stats to update "Last Updated" timestamp
		const stats = await offlineWorker.getCacheStats();
		itemStore.cacheStats = stats;

		log.success("Manual refresh completed (items, customers, stock)");
	} catch (error) {
		log.error("Manual refresh failed:", error);
	}
}

function handleClearCache() {
	showClearCacheDialog.value = true;
}

async function confirmClearCache() {
	try {
		// Keep overlay open to show clearing animation
		log.info("Clearing cached data...");

		// Import the clear functions from db.js
		const { clearCachedData, clearBrowserCache } = await import("@/utils/offline/db.js");

		// Clear IndexedDB cache (preserves invoices, drafts, and settings by default)
		const dbResult = await clearCachedData({
			preserveInvoices: true,
			preserveDrafts: true,
			preserveSettings: true,
		});

		// Clear browser localStorage and sessionStorage
		const browserResult = clearBrowserCache();

		if (dbResult.success && browserResult.success) {
			log.success("Cache cleared successfully", {
				db: dbResult.cleared,
				browser: browserResult.cleared,
			});

			// Invalidate item store cache
			itemStore.invalidateCache();

			// Reload items to fetch fresh data
			if (itemsSelectorRef.value) {
				await itemsSelectorRef.value.loadItems();
			}

			// Refresh stock
			await stockStore.refresh(null, shiftStore.profileWarehouse);

			// Update cache stats
			const stats = await offlineWorker.getCacheStats();
			itemStore.cacheStats = stats;

			// Close overlay and reset state
			showClearCacheDialog.value = false;
			if (clearCacheOverlayRef.value) {
				clearCacheOverlayRef.value.reset();
			}

			showSuccess(__("All cached data has been cleared successfully"));
		} else {
			throw new Error("Failed to clear cache completely");
		}
	} catch (error) {
		log.error("Error clearing cache:", error);

		// Close overlay on error
		showClearCacheDialog.value = false;
		if (clearCacheOverlayRef.value) {
			clearCacheOverlayRef.value.reset();
		}

		showError(__("Failed to clear cache. Please try again."));
	}
}

async function handleEditOfflineInvoice(invoice) {
	try {
		if (offlineStore.isSyncing) {
			showWarning(__("Cannot edit while syncing — please wait for sync to finish."));
			return;
		}

		if (invoice.data?.was_printed) {
			uiStore.showError(
				__("Cannot edit printed invoice"),
				__(
					"A receipt for this invoice was already printed — the customer may have a physical copy. Use Return Invoice to issue a credit note instead."
				)
			);
			return;
		}

		cartStore.clearCart();

		const invoiceData = invoice.data;

		if (invoiceData.customer) {
			cartStore.setCustomer(invoiceData.customer);
		}

		if (invoiceData.items && invoiceData.items.length > 0) {
			for (const item of invoiceData.items) {
				// Use autoAdd=true to skip stock validation when loading saved invoices
				// Check both quantity and qty fields since items are stored with 'quantity'
				cartStore.addItem(
					item,
					item.quantity || item.qty || 1,
					true,
					shiftStore.currentProfile
				);
			}
		}

		// RFID counter: the pieces read on that bill go back on the tray
		const rfidReads = invoiceData.rfid_offline;
		if (rfidStore.enabled && rfidReads?.codes?.length) {
			rfidStore.releaseOfflineCodes(rfidReads);
			const { missing, events } = await rfidStore.restore({
				basket: null,
				epcs: rfidReads.codes,
				keys: rfidReads.keys || [],
			});
			if (missing || events?.length) {
				showWarning(
					events?.[0]?.message ||
						__("{0} piece(s) of this bill could not be read again. Check the tray.", [missing])
				);
			}
		}

		// Initialize cart hash for the loaded cart so watchers work correctly
		previousCartHash = computeCartHash();

		// Record the edit source so the next checkout can supersede the
		// original queue row (preserving audit trail instead of deleting it).
		editingOfflineContext = {
			originalQueueId: invoice.id,
			originalOfflineId: invoice.offline_id,
		};
		cartStore.adoptCheckout(invoice.offline_id);

		showSuccess(__("Invoice loaded to cart for editing"));
	} catch (error) {
		log.error("Error editing offline invoice:", error);
	}
}

async function handleDeleteOfflineInvoice(invoiceId) {
	try {
		if (offlineStore.isSyncing) {
			showWarning(__("Cannot delete while syncing — please wait for sync to finish."));
			return;
		}
		await offlineStore.deleteOfflineInvoice(invoiceId);
	} catch (error) {
		log.error("Error deleting offline invoice:", error);
	}
}

async function handleSyncClick() {
	if (offlineStore.hasPendingInvoices || offlineStore.billsOnServer) {
		await offlineStore.loadPendingInvoices();
		uiStore.showOfflineInvoicesDialog = true;
		return;
	}

	showSuccess(__("No pending invoices to sync"));
}

async function handleSyncAll() {
	if (offlineStore.isOffline) {
		showWarning(__("Cannot sync while offline"));
		return;
	}

	try {
		const result = await offlineStore.syncAllPending();

		// Refresh stock after successful sync (when online)
		if (result.success > 0 && itemsSelectorRef.value) {
			await itemsSelectorRef.value.loadItems();
		}

		await offlineStore.loadPendingInvoices();
		if (result.stopped) {
			showWarning(
				__("Sending stopped: the server did not answer. {0} bill(s) are safe on this counter and go by themselves.", [
					offlineStore.pendingInvoicesCount,
				])
			);
		} else if (result.failed > 0 && result.errors && result.errors.length > 0) {
			const firstError = result.errors[0];
			const errorContext = parseError(firstError.error);

			uiStore.showError(
				errorContext.title,
				__(
					"Failed to sync invoice for {0}\n\n${1}\n\nYou can delete this invoice from the offline queue if you don't need it.",
					[firstError.customer, errorContext.message]
				),
				errorContext.technicalDetails || __("Invoice ID: {0}", [firstError.invoiceId]),
				"sync",
				{ failedInvoiceId: firstError.invoiceId }
			);
		} else if (result.failed > 0) {
			showWarning(__("{0} invoice(s) failed to sync", [result.failed]));
		}
	} catch (error) {
		log.error("Sync error:", error);
		const errorContext = parseError(error);
		uiStore.showError(
			errorContext.title,
			errorContext.message,
			errorContext.technicalDetails,
			"sync"
		);
	}
}

// Resizable layout helpers
function updateLayoutBounds() {
	if (!containerRef.value) return;
	const containerWidth = containerRef.value.offsetWidth;
	uiStore.updateLayoutBounds(containerWidth);
}

function startResize(event) {
	if (!containerRef.value || !dividerRef.value) {
		return;
	}
	if (event.isPrimary === false) {
		return;
	}
	if (event.button !== undefined && event.button !== 0 && event.pointerType !== "touch") {
		return;
	}

	updateLayoutBounds();

	resizeState = {
		pointerId: event.pointerId,
		startX: event.clientX,
		startWidth: uiStore.leftPanelWidth,
		containerWidth: containerRef.value?.offsetWidth ?? 1120,
	};

	uiStore.setResizing(true);

	bodyStyleSnapshot = {
		cursor: document.body.style.cursor,
		userSelect: document.body.style.userSelect,
	};

	// Add document-level event listeners for dragging
	document.addEventListener("pointermove", handleResize);
	document.addEventListener("pointerup", stopResize);
	document.addEventListener("pointercancel", stopResize);

	dividerRef.value.setPointerCapture?.(event.pointerId);
	document.body.style.cursor = "col-resize";
	document.body.style.userSelect = "none";
	event.preventDefault();
}

function handleResize(event) {
	if (
		!uiStore.isResizing ||
		!resizeState ||
		(event.pointerId ?? resizeState.pointerId) !== resizeState.pointerId
	) {
		return;
	}

	event.preventDefault();

	const containerWidth = containerRef.value?.offsetWidth ?? resizeState.containerWidth;
	resizeState.containerWidth = containerWidth;

	const deltaX = event.clientX - resizeState.startX;
	// In RTL, dragging right should decrease width, so invert deltaX
	const adjustedDelta = isRTL.value ? -deltaX : deltaX;
	const rawWidth = resizeState.startWidth + adjustedDelta;

	uiStore.setLeftPanelWidth(rawWidth, containerWidth);
}

function stopResize(event) {
	if (!uiStore.isResizing || !resizeState) {
		return;
	}

	if (event?.pointerId !== undefined && event.pointerId !== resizeState.pointerId) {
		return;
	}

	if (event?.preventDefault) {
		event.preventDefault();
	}

	// Remove document-level event listeners
	document.removeEventListener("pointermove", handleResize);
	document.removeEventListener("pointerup", stopResize);
	document.removeEventListener("pointercancel", stopResize);

	if (dividerRef.value?.hasPointerCapture?.(resizeState.pointerId)) {
		dividerRef.value.releasePointerCapture(resizeState.pointerId);
	}

	uiStore.setResizing(false);
	resizeState = null;
	restoreBodyStyles();
	updateLayoutBounds();
}

function restoreBodyStyles() {
	if (!bodyStyleSnapshot) {
		return;
	}

	document.body.style.cursor = bodyStyleSnapshot.cursor || "";
	document.body.style.userSelect = bodyStyleSnapshot.userSelect || "";
	bodyStyleSnapshot = null;
}

// Management and Promotion handlers
function handleManagementMenuClick(menuItem) {
	if (menuItem === "promotions") {
		showPromotionManagement.value = true;
	} else if (menuItem === "settings") {
		showPOSSettings.value = true;
	} else if (menuItem === "invoices") {
		// Load invoice history data before showing
		loadInvoiceHistoryData();
		// Load drafts data
		draftsStore.loadDrafts();
		showInvoiceManagement.value = true;
	} else if (menuItem === "products") {
		// Open Stock Lookup dialog in search mode
		showStockLookup.value = true;
	}
}

// Load invoice history data
async function loadInvoiceHistoryData() {
	log.info("Loading invoice history data for profile:", shiftStore.profileName);

	// Also reload drafts
	await draftsStore.loadDrafts();

	// Check if offline - use cached data
	if (offlineStore.isOffline) {
		log.info("Offline mode - loading invoice history from cache");
		try {
			const cachedInvoices = await getCachedInvoiceHistory(shiftStore.profileName, {
				limit: 100,
			});
			invoiceHistoryData.value = cachedInvoices || [];
			log.info("Loaded", invoiceHistoryData.value.length, "invoices from offline cache");
		} catch (error) {
			log.error("Error loading cached invoice history:", error);
			invoiceHistoryData.value = [];
		}
		return;
	}

	try {
		// Use custom API from pos_next.api.invoices
		const result = await call("pos_next.api.invoices.get_invoices", {
			pos_profile: shiftStore.profileName,
			limit: 100,
		});

		invoiceHistoryData.value = result || [];
		log.info("Loaded invoice history:", invoiceHistoryData.value.length, "invoices");

		// Cache invoices for offline use
		if (result && result.length > 0) {
			cacheInvoiceHistory(result, shiftStore.profileName);
		}
	} catch (error) {
		log.error("Error loading invoice history:", error);

		// Fallback to cached data on error
		try {
			const cachedInvoices = await getCachedInvoiceHistory(shiftStore.profileName, {
				limit: 100,
			});
			if (cachedInvoices && cachedInvoices.length > 0) {
				invoiceHistoryData.value = cachedInvoices;
				log.info("Loaded", cachedInvoices.length, "invoices from cache (fallback)");
				return;
			}
		} catch (cacheError) {
			log.error("Error loading fallback cache:", cacheError);
		}

		invoiceHistoryData.value = [];
	}
}

// Handle invoice actions from InvoiceManagement
function handleViewInvoice(invoice) {
	selectedInvoiceForView.value = invoice.name || invoice;
	showInvoiceDetail.value = true;
}

// Centralized print handler - uses printInvoice.js utilities
/**
 * Print a bill. Called from a click (Print buttons) or right after checkout with a
 * window that checkout opened in advance. The window has to open inside the click:
 * the browser blocks one opened seconds later, after the server calls below.
 */
async function handlePrintInvoice(invoiceData, { printWindow, throwOnError = false } = {}) {
	if (printWindow === undefined) {
		printWindow = posSettingsStore.silentPrint ? null : openPrintWindow();
	}
	try {
		invoiceData = await hydrateLocalOnlyInvoice(invoiceData || {});
		const offlineSnapshot = uiStore.lastOfflinePrintDoc;
		if (
			invoiceData?.name &&
			offlineSnapshot?.name === invoiceData.name &&
			offlineSnapshot.items?.length > 0
		) {
			invoiceData = offlineSnapshot;
		}

		// Silent print path — send directly to thermal printer via QZ Tray
		if (posSettingsStore.silentPrint) {
			const result = await printWithSilentFallback(invoiceData, null, printWindow);
			if (result.method === "browser") {
				log.info("Used browser print fallback");
			}
			if (!result.success) throw new Error(__("Printer and browser print both failed"));
			return;
		}

		// Standard browser print path
		if (invoiceData.items && Array.isArray(invoiceData.items)) {
			await printInvoice(invoiceData, null, null, printWindow);
		} else {
			// If it's just an invoice object with name, fetch and print
			// printInvoiceByName will automatically fetch the print format from the invoice's POS Profile
			await printInvoiceByName(invoiceData.name, null, null, printWindow);
		}
	} catch (error) {
		log.error("Error printing invoice:", error);
		closePrintWindow(printWindow);
		if (throwOnError) throw error;
		// window.frappe.msgprint does not exist on /pos: the error used to vanish
		showError(error?.message || __("Failed to print invoice"));
	}
}

// Note: handleLoadDraft already exists above, will delegate to it
function handleLoadDraftFromManagement(draft) {
	handleLoadDraft(draft);
	showInvoiceManagement.value = false;
}

function handleDeleteDraft(draftId) {
	draftsStore.deleteDraft(draftId);
}

async function handleWarehouseChanged(newWarehouse) {
	log.info("Warehouse changed to:", newWarehouse);

	try {
		// Update the shift store with new warehouse
		if (shiftStore.currentProfile) {
			shiftStore.currentProfile.warehouse = newWarehouse;
		}

		// Clear item search cache to force reload from new warehouse
		itemStore.invalidateCache();

		// Reload items with new warehouse stock quantities
		if (itemsSelectorRef.value) {
			await itemsSelectorRef.value.loadItems();
		}

		showSuccess(__("Switched to {0}. Stock quantities refreshed.", [newWarehouse]));
	} catch (error) {
		log.error("Error handling warehouse change:", error);
		showWarning(__("Warehouse updated but failed to reload stock. Please refresh manually."));
	}
}

function handlePromotionSaved(data) {
	showSuccess(data.message || __("Promotion saved successfully"));
}

// Optimized tab switching for mobile with RAF for smooth transitions
function handleTabSwitch(tab) {
	// Use requestAnimationFrame to ensure smooth transitions
	requestAnimationFrame(() => {
		uiStore.setMobileTab(tab);
	});
}
</script>
