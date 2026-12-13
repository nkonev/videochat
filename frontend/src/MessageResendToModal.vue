<template>
    <v-row justify="center">
        <v-dialog v-model="show" max-width="700" height="100%" scrollable :persistent="hasSearchString()">
            <v-card>
                <v-card-title class="d-flex align-center ml-1 py-1">
                    <template v-if="showSearchButton">
                        {{ $vuetify.locale.t('$vuetify.resend_to') }}
                    </template>
                    <v-spacer/>
                    <CollapsedSearch :provider="{
                      getModelValue: this.getModelValue,
                      setModelValue: this.setModelValue,
                      getShowSearchButton: this.getShowSearchButton,
                      setShowSearchButton: this.setShowSearchButton,
                      searchName: this.searchName,
                      textFieldVariant: 'outlined',
                    }" paddings-y="true"/>

                </v-card-title>

                <v-card-text class="ma-0 pa-0 resend-to-wrapper">
                    <v-list class="py-0" v-if="!loading">
                        <template v-if="chats.length > 0">
                            <template v-for="(item, index) in chats">
                                <v-hover v-slot="{ isHovering, props }">
                                    <v-list-item @click="resendMessageTo(item.id)" v-bind="props" class="list-item-prepend-spacer">
                                        <template v-slot:prepend v-if="hasLength(item.avatar)">
                                            <v-avatar :image="item.avatar"></v-avatar>
                                        </template>
                                        <v-list-item-title class="chat-name" v-html="getChatName(item, isHovering)"></v-list-item-title>
                                    </v-list-item>
                                    <v-divider></v-divider>
                                </v-hover>
                            </template>
                        </template>
                        <template v-else>
                            <v-card-text>{{ $vuetify.locale.t('$vuetify.no_chats') }}</v-card-text>
                        </template>
                    </v-list>
                    <v-progress-circular
                        class="ma-4"
                        v-else
                        indeterminate
                        color="primary"
                    ></v-progress-circular>
                </v-card-text>
                <v-card-actions class="my-actions d-flex flex-wrap flex-row">
                    <v-spacer></v-spacer>
                    <v-btn
                        variant="elevated"
                        color="red"
                        @click="closeModal()"
                    >
                        {{ $vuetify.locale.t('$vuetify.close') }}
                    </v-btn>
                </v-card-actions>

            </v-card>
        </v-dialog>
    </v-row>
</template>

<script>

import bus, {
  CHAT_ADD, CHAT_DELETED, CHAT_EDITED, LOGGED_OUT,
  OPEN_RESEND_TO_MODAL, REFRESH_ON_WEBSOCKET_RESTORED,
} from "./bus/bus";
import {findIndex, hasLength, replaceOrPrepend} from "./utils";
import axios from "axios";
import debounce from "lodash/debounce";
import CollapsedSearch from "@/CollapsedSearch.vue";
import Mark from "mark.js";
import {mapStores} from "pinia";
import {useChatStore} from "@/store/chatStore.js";

const PAGE_SIZE = 40;

export default {
    data () {
        return {
            show: false,
            searchString: null,
            chats: [ ], // max 20 items and search
            loading: false,
            messageDto: null,
            showSearchButton: true,
            markInstance: null,
            dataLoaded: false,
        }
    },

    methods: {
        hasLength,
        showModal(messageDto) {
            this.messageDto = messageDto;

            this.show = true;

            if (!this.dataLoaded) {
                this.loadData();
            } else {
                //
            }
        },
        loadData(silent) {
            if (!this.show) {
                return
            }
            if (!silent) {
                this.loading = true;
            }
            axios.get(`/api/chat/search`, {
              params: {
                size: PAGE_SIZE,
                searchString: this.searchString,
                tetATetSelfFirst: true,
              }
            }).then(({data}) => {
                this.chats = data.items;
            }).finally(()=>{
                if (!silent) {
                    this.loading = false;
                }
                this.dataLoaded = true;
                this.performMarking();
            })
        },
        getChatName(item, isHovering) {
            let bldr = '<span>' + item.name + '</span>';
            bldr += " ";
            bldr += '<span class="gray-colored">' + this.getSubtitle(item, isHovering) + '</span>';
            return bldr;
        },
        hasSearchString() {
            return hasLength(this.searchString)
        },
        doSearch(){
            this.loadData();
        },
        resendMessageTo(chatId) {
            const messageDto = {
                embedMessage: {
                    id: this.messageDto.id,
                    chatId: parseInt(this.chatId),
                    embedType: "resend"
                }
            };
            axios.post(`/api/chat/${chatId}/message`, messageDto).then(({data})=> {
                this.closeModal();

                if (this.chatId != chatId) {
                    this.chatStore.tempGoToChatId = chatId;
                    this.chatStore.tempGoToMessageId = data.id;
                    this.chatStore.tempGoToText = this.$vuetify.locale.t('$vuetify.message_was_resent');
                    this.chatStore.showTempGoTo = true;
                }
            })
        },
        getModelValue() {
            return this.searchString
        },
        setModelValue(v) {
            this.searchString = v
        },
        getShowSearchButton() {
            return this.showSearchButton
        },
        setShowSearchButton(v) {
            this.showSearchButton = v
        },
        searchName() {
            return this.$vuetify.locale.t('$vuetify.search_by_chats')
        },
        performMarking() {
            this.$nextTick(()=>{
                if (hasLength(this.searchString)) {
                    this.markInstance.unmark();
                    this.markInstance.mark(this.searchString);
                }
            })
        },

        addItem(dto) {
            if (!this.dataLoaded) {
                return
            }
            axios.post(`/api/chat/filter`, {
                searchString: this.searchString,
                chatId: dto.id
            }).then(({data}) => {
                if (data.found) {
                    console.log("Adding item", dto);
                    this.markInstance.unmark();
                    replaceOrPrepend(this.chats, [dto]);
                    if (this.chats.length > PAGE_SIZE) {
                        this.chats.splice(this.chats.length - 1, 1);
                    }
                    this.performMarking();
                }
            })
        },
        changeItem(dto) {
            this.addItem(dto)
        },
        removeItem(dto) {
            if (!this.dataLoaded) {
                return
            }
            const idxToRemove = findIndex(this.chats, dto);
            if (idxToRemove !== -1) {
                this.chats.splice(idxToRemove, 1);
            }

            // yes, we neglect checking `this.totalCount > PAGE_SIZE &&`
            const notEnoughItemsOnPage = this.chats.length < PAGE_SIZE;
            if (notEnoughItemsOnPage) {
                this.loadData(true);
            }
        },
        getSubtitle(item, isHovering) {
          if ( isHovering ) {
            if (item.tetATetSelf) {
              return this.$vuetify.locale.t('$vuetify.resend_to_myself')
            } else {
              return this.$vuetify.locale.t('$vuetify.resend_to_here')
            }
          } else {
            return ''
          }
        },
        onLogout() {
            this.reset();
            this.closeModal();
        },
        closeModal() {
            this.show = false;
            this.messageDto = null;
            this.showSearchButton = true;
        },
        reset() {
            this.dataLoaded = false;
            this.messageDto = null;
            this.chats = [];
            this.loading = false;
            this.searchString = null;
        },
        shouldReactOnPageChange() {
            return false
        },
        onWsRestoredRefresh() {
          if (this.dataLoaded) {
            this.doSearch();
          }
        },
    },
    computed: {
        chatId() {
            return this.$route.params.id
        },
        ...mapStores(useChatStore),
    },
    components: {
        CollapsedSearch
    },
    watch: {
        show(newValue) {
            if (!newValue) {
                this.closeModal();
            }
        },
        searchString (searchString) {
            this.doSearch();
        },
        '$route.params.id' : {
            handler: function (newValue, oldValue) {
                if (this.dataLoaded) {
                    console.info("resetting due to path id change");
                    this.reset();
                }
            }
        },
    },
    created() {
        this.doSearch = debounce(this.doSearch, 700);
    },
    mounted() {
        this.markInstance = new Mark(".resend-to-wrapper .chat-name");
        bus.on(OPEN_RESEND_TO_MODAL, this.showModal);

        bus.on(LOGGED_OUT, this.onLogout);
        bus.on(CHAT_ADD, this.addItem);
        bus.on(CHAT_EDITED, this.changeItem);
        bus.on(CHAT_DELETED, this.removeItem);
        bus.on(REFRESH_ON_WEBSOCKET_RESTORED, this.onWsRestoredRefresh);
    },
    beforeUnmount() {
        this.markInstance.unmark();
        this.markInstance = null;
        bus.off(OPEN_RESEND_TO_MODAL, this.showModal);

        bus.off(LOGGED_OUT, this.onLogout);
        bus.off(CHAT_ADD, this.addItem);
        bus.off(CHAT_EDITED, this.changeItem);
        bus.off(CHAT_DELETED, this.removeItem);
        bus.off(REFRESH_ON_WEBSOCKET_RESTORED, this.onWsRestoredRefresh);
    },
}
</script>

<style lang="stylus">
.gray-colored {
    color gray !important
}
</style>
