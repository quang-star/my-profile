package dev.quang.portfolio;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.Mockito.*;

import com.fasterxml.jackson.databind.ObjectMapper;
import dev.quang.portfolio.entity.CachedIconEntity;
import dev.quang.portfolio.repository.CachedIconRepository;
import dev.quang.portfolio.service.IconCacheService;
import dev.quang.portfolio.service.IconCacheService.RateLimitExceededException;
import java.util.List;
import java.util.Optional;
import java.util.concurrent.atomic.AtomicInteger;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;

class IconCacheServiceTest {

    @Test
    void sanitizeSvgStripsScriptsEventHandlersForeignObjectUseAndUnsafeUrls() {
        String dirty = """
                <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" width="48" height="48"
                     onclick="alert(1)" style="fill:url(http://evil.example/x)" class="bad" id="x1">
                  <script>alert('xss')</script>
                  <foreignObject><div>evil</div></foreignObject>
                  <use href="#bad"/>
                  <path d="M12 2L2 22h20z" fill="currentColor" onmouseover="evil()" stroke="url(#bad)"/>
                </svg>
                """;

        Optional<String> result = IconCacheService.sanitizeSvg(dirty);
        assertThat(result).isPresent();
        String svg = result.get();
        assertThat(svg).doesNotContain("<script", "onclick", "onmouseover", "foreignObject", "<use", "url(", "class=", "id=");
        assertThat(svg).contains("width=\"1em\"", "height=\"1em\"", "aria-hidden=\"true\"", "viewBox=\"0 0 24 24\"");
        assertThat(svg).contains("<path d=\"M12 2L2 22h20z\" fill=\"currentColor\"");
    }

    @Test
    void sanitizeSvgRejectsSvgWithoutDrawableShapes() {
        String emptySvg = "<svg xmlns=\"http://www.w3.org/2000/svg\" viewBox=\"0 0 24 24\"><g></g></svg>";
        assertThat(IconCacheService.sanitizeSvg(emptySvg)).isEmpty();
    }

    @Test
    void invalidPrefixOrNameThrowsIllegalArgumentException() {
        CachedIconRepository repo = mock(CachedIconRepository.class);
        IconCacheService service = new IconCacheService(repo, new ObjectMapper());

        assertThat(IconCacheService.normalizePrefix("FA6-BRANDS")).isEqualTo("fa6-brands");
        assertThatThrownBy(() -> service.getOrFetchSvg("../etc", "passwd"))
                .isInstanceOf(IllegalArgumentException.class);
        assertThatThrownBy(() -> service.getOrFetchSvg("unknown-pack", "github"))
                .isInstanceOf(IllegalArgumentException.class);
        assertThatThrownBy(() -> service.getOrFetchSvg("fa6 brands", "github"))
                .isInstanceOf(IllegalArgumentException.class);
        assertThatThrownBy(() -> service.getOrFetchSvg("fa6-brands", "bad/name"))
                .isInstanceOf(IllegalArgumentException.class);
    }

    @Test
    void dbCacheHitReturnsStoredSvgWithoutFetchingRemote() {
        CachedIconRepository repo = mock(CachedIconRepository.class);
        CachedIconEntity cached = new CachedIconEntity();
        cached.setIconKey("fa6-brands:github");
        cached.setPrefix("fa6-brands");
        cached.setIconName("github");
        cached.setSvgContent("<svg xmlns=\"http://www.w3.org/2000/svg\" viewBox=\"0 0 24 24\" width=\"1em\" height=\"1em\" aria-hidden=\"true\"><path d=\"M0 0h24v24H0z\"/></svg>");
        when(repo.findById("fa6-brands:github")).thenReturn(Optional.of(cached));

        IconCacheService service = new IconCacheService(repo, new ObjectMapper()) {
            @Override
            protected Optional<String> fetchIconSvgFromRemote(String prefix, String name) {
                throw new AssertionError("Should not hit remote when cached in DB");
            }
        };

        Optional<String> first = service.getOrFetchSvg("fa6-brands", "github.svg");
        Optional<String> second = service.getOrFetchSvg("fa6-brands", "github");

        assertThat(first).contains(cached.getSvgContent());
        assertThat(second).contains(cached.getSvgContent());
        verify(repo, times(1)).findById("fa6-brands:github");
    }

    @Test
    void cacheMissFetchesSanitizesAndPersistsToDb() {
        CachedIconRepository repo = mock(CachedIconRepository.class);
        when(repo.findById("fa6-regular:envelope")).thenReturn(Optional.empty());

        IconCacheService service = new IconCacheService(repo, new ObjectMapper()) {
            @Override
            protected Optional<String> fetchIconSvgFromRemote(String prefix, String name) {
                return Optional.of("<svg viewBox=\"0 0 512 512\"><script>bad()</script><path fill=\"currentColor\" d=\"M1 1\"/></svg>");
            }
        };

        Optional<String> result = service.getOrFetchSvg("fa6-regular", "envelope");
        assertThat(result).isPresent();
        assertThat(result.get()).doesNotContain("<script").contains("width=\"1em\"");

        ArgumentCaptor<CachedIconEntity> captor = ArgumentCaptor.forClass(CachedIconEntity.class);
        verify(repo).save(captor.capture());
        assertThat(captor.getValue().getIconKey()).isEqualTo("fa6-regular:envelope");
        assertThat(captor.getValue().getSvgContent()).isEqualTo(result.get());
    }

    @Test
    void searchIconsFiltersValidAllowedIconIds() {
        CachedIconRepository repo = mock(CachedIconRepository.class);
        IconCacheService service = new IconCacheService(repo, new ObjectMapper()) {
            @Override
            protected Optional<String> fetchSearchJsonFromRemote(String query, int limit) {
                return Optional.of("{\"icons\":[\"simple-icons:laravel\",\"bad/icon\",\"disallowed-pack:x\",\"fa6-brands:github\"]}");
            }
        };

        List<String> results = service.searchIcons("laravel", 10);
        assertThat(results).containsExactly("simple-icons:laravel", "fa6-brands:github");
    }

    @Test
    void negativeCachePreventsRepeatedRemoteFetchFor404Icon() {
        CachedIconRepository repo = mock(CachedIconRepository.class);
        when(repo.findById("fa6-solid:missing-icon")).thenReturn(Optional.empty());
        AtomicInteger remoteCalls = new AtomicInteger(0);

        IconCacheService service = new IconCacheService(repo, new ObjectMapper()) {
            @Override
            protected Optional<String> fetchIconSvgFromRemote(String prefix, String name) {
                remoteCalls.incrementAndGet();
                return Optional.empty();
            }
        };

        assertThat(service.getOrFetchSvg("fa6-solid", "missing-icon", "1.2.3.4")).isEmpty();
        assertThat(service.getOrFetchSvg("fa6-solid", "missing-icon", "1.2.3.4")).isEmpty();
        assertThat(remoteCalls.get()).isEqualTo(1);
    }

    @Test
    void rateLimitsExcessiveCacheMissesPerIpWhileAllowingCachedHits() {
        CachedIconRepository repo = mock(CachedIconRepository.class);
        CachedIconEntity cached = new CachedIconEntity();
        cached.setIconKey("fa6-brands:github");
        cached.setPrefix("fa6-brands");
        cached.setIconName("github");
        cached.setSvgContent("<svg xmlns=\"http://www.w3.org/2000/svg\" viewBox=\"0 0 24 24\" width=\"1em\" height=\"1em\" aria-hidden=\"true\"><path d=\"M0 0\"/></svg>");
        when(repo.findById("fa6-brands:github")).thenReturn(Optional.of(cached));

        IconCacheService service = new IconCacheService(repo, new ObjectMapper(), true) {
            @Override
            protected Optional<String> fetchIconSvgFromRemote(String prefix, String name) {
                return Optional.empty();
            }
        };

        for (int i = 0; i < 30; i++) {
            service.getOrFetchSvg("fa6-solid", "miss-" + i, "9.9.9.9");
        }
        assertThatThrownBy(() -> service.getOrFetchSvg("fa6-solid", "miss-31", "9.9.9.9"))
                .isInstanceOf(RateLimitExceededException.class);

        // Cached hit still works even after uncached miss quota is exhausted
        assertThat(service.getOrFetchSvg("fa6-brands", "github", "9.9.9.9")).isPresent();
    }
}
