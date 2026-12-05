import debounce from "lodash/debounce";

export const directionTop = 'top';
export const directionBottom = 'bottom';

// expects getMaxItemsLength(),
// bottomElementSelector(), topElementSelector(), getItemId(id),
// load(), onFirstLoad(), initialDirection(), saveScroll(), scrollerSelector(),
// reduceTop(), reduceBottom()
// onScrollCallback(), afterScrollRestored()
// onScroll() should be called from template

export default (name) => {
  return {
    data() {
      return {
        items: [],
        observer: null,

        isFirstLoad: true,

        scrollerDiv: null,

        aDirection: this.initialDirection(),

        scrollerProbeCurrent: 0,
        scrollerProbePrevious: 0,

        preservedScroll: 0,
        
        callbackEnabled: false,
        isInfiniteScrollReloading: false,
      }
    },
    methods: {
      cssStr(el) {
        return el.tagName.toLowerCase() + (el.id ? '#' + el.id : "") + '.' + (Array.from(el.classList)).join('.')
      },

      async reduceListIfNeed() {
        if (this.items.length > this.getMaxItemsLength()) {
          return this.$nextTick(() => {
            if (this.isTopDirection()) {
                this.reduceBottom();
            } else {
                this.reduceTop();
            }
            console.log("Reduced to", this.getMaxItemsLength(), "in", name);
          });
        }
      },
      reduceListAfterAdd(fromTop) {
        if (this.items.length > this.getMaxItemsLength()) {
            if (fromTop) {
                this.reduceTop();
            } else {
                this.reduceBottom();
            }
            console.log("Reduced after add to", this.getMaxItemsLength(), "in", name);
        }
      },
      onScroll(e) {
        if (this.onScrollCallback) {
          this.onScrollCallback();
        }

        this.scrollerProbePrevious = this.scrollerProbeCurrent;
        this.scrollerProbeCurrent = this.scrollerDiv.scrollTop;
        // console.debug("onScroll in", name, " prev=", this.scrollerProbePrevious, "cur=", this.scrollerProbeCurrent);

        this.trySwitchDirection();
      },
      trySwitchDirection() {
        if (this.scrollerProbeCurrent != 0 && this.scrollerProbeCurrent > this.scrollerProbePrevious && this.isTopDirection()) {
          this.aDirection = directionBottom;
          // console.debug("Infinity scrolling direction has been changed to bottom");
        } else if (this.scrollerProbeCurrent != 0 && this.scrollerProbePrevious > this.scrollerProbeCurrent && !this.isTopDirection()) {
          this.aDirection = directionTop;
          // console.debug("Infinity scrolling direction has been changed to top");
        } else {
          // console.debug("Infinity scrolling direction has been remained untouched", this.aDirection);
        }
      },
      isTopDirection() {
        return this.aDirection === directionTop
      },

      async restoreScroll(top) {
          return this.$nextTick(()=>{
            const restored = this.preservedScroll;
            const q = this.scrollerSelector() + " " + "#"+this.getItemId(restored);
            const el = document.querySelector(q);
            console.debug("Restored scroll to element id", restored, "in", name, "selector", q, "element", el);
            el?.scrollIntoView({behavior: 'instant', block: top ? "start": "end"});
            if (this.afterScrollRestored) {
              this.afterScrollRestored(el)
            }
          })
      },

      // invoked from reset()
      resetInfiniteScrollVars() {
          this.items = [];
          this.isFirstLoad = true;
          this.aDirection = this.initialDirection();
          this.scrollerProbePrevious = 0;
          this.scrollerProbeCurrent = 0;
          this.preservedScroll = null;
      },
      async initialLoad() {
        await this.$nextTick(()=>{
            if (this.scrollerDiv == null) {
                this.scrollerDiv = document.querySelector(this.scrollerSelector());
            }
        })
        const loadedResult = await this.load();
        await this.$nextTick();
        await this.onFirstLoad(loadedResult);
        this.isFirstLoad = false;
      },

      async loadTop() {
          console.log("going to load top in", name);
          this.saveScroll(true); // saves scroll between new portion load
          await this.load(); // restores scroll after new portion load
          await this.$nextTick();
          await this.reduceListIfNeed();
          await this.restoreScroll(true);
      },

      async loadBottom() {
          console.log("going to load bottom in", name);
          this.saveScroll(false);
          await this.load();
          await this.$nextTick();
          await this.reduceListIfNeed();
          await this.restoreScroll(false);
      },
      isReady() {
          return this.scrollerDiv != null
      },
      initScroller() {
        if (!this.isReady()) {
          throw "You have to invoke initialLoad() first"
        }

        // https://developer.mozilla.org/en-US/docs/Web/API/Intersection_Observer_API
        const options = {
            root: this.scrollerDiv,
            rootMargin: "0px",
            threshold: 0.0,
        };
        const observerCallback0 = async (entries, observer) => {
          if (!this.callbackEnabled || this.isInfiniteScrollReloading) {
            return
          }
          const mappedEntries = entries.map((entry) => {
            return {
              entry,
              elementName: this.cssStr(entry.target)
            }
          });
          const lastElementEntries = mappedEntries.filter(en => en.entry.intersectionRatio > 0 && en.elementName.includes(this.topElementSelector()));
          const lastElementEntry = lastElementEntries.length ? lastElementEntries[lastElementEntries.length-1] : null;

          const firstElementEntries = mappedEntries.filter(en => en.entry.intersectionRatio > 0 && en.elementName.includes(this.bottomElementSelector()));
          const firstElementEntry = firstElementEntries.length ? firstElementEntries[firstElementEntries.length-1] : null;

          console.log("Invoking callback in", name, mappedEntries);

          if (this.items.length && lastElementEntry && lastElementEntry.entry.isIntersecting) {
            console.debug("attempting to load top", this.isTopDirection(), "in", name);
            if (this.isTopDirection()) {
              await this.loadTop();
            }
          }
          if (this.items.length && firstElementEntry && firstElementEntry.entry.isIntersecting) {
            console.debug("attempting to load bottom", !this.isTopDirection(), "in", name);
            if (!this.isTopDirection()) {
              await this.loadBottom();
            }
          }
        };

        this.observer = new IntersectionObserver(observerCallback0, options);
        this.observer.observe(document.querySelector(this.scrollerSelector() + " " + this.bottomElementSelector()));
        this.observer.observe(document.querySelector(this.scrollerSelector() + " " + this.topElementSelector()));
      },
      async destroyScroller() {
          return this.$nextTick(()=>{
              this.observer?.disconnect();
              this.observer = null;
              this.scrollerDiv = null;
          })
      },
      updateCallbackEnabled() {
          if (document.visibilityState === "hidden") {
            this.callbackEnabled = false;
          } else if (document.visibilityState === "visible") {
            this.callbackEnabled = true;
          }
      },
      onVisibilityChange() {
          this.updateCallbackEnabled()
      },
      async installScroller() {
        document.addEventListener("visibilitychange", this.onVisibilityChange);

        this.updateCallbackEnabled();

        await this.$nextTick();
        
        this.initScroller();
        console.log("Scroller", name, "has been installed");
        // tests in Firefox
        // a) refresh page 30 times
        // b) refresh page 30 times when the hash is present (#message-523)
        // c) input search string - search by messages
      },
      async uninstallScroller() {
        await this.destroyScroller();
        this.reset();
        console.log("Scroller", name, "has been uninstalled");

        document.removeEventListener("visibilitychange", this.onVisibilityChange);
        this.isInfiniteScrollReloading = false;
      },
      async reloadItems() {
        try {
            this.isInfiniteScrollReloading = true;
            await this.reset();
            await this.$nextTick();
            await this.initialLoad();
        } finally {
            this.isInfiniteScrollReloading = false;
        }
      },
    }
  }
}
