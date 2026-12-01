package dev.quang.portfolio.repository;

import dev.quang.portfolio.entity.CachedIconEntity;
import org.springframework.data.jpa.repository.JpaRepository;

public interface CachedIconRepository extends JpaRepository<CachedIconEntity, String> {
}
